/*
  DESA KAWASPADA - MAKET DEMO
  ESP8266 NodeMCU ESP-12E

  VERSI 5.1 - TANPA COMPILE ULANG: Wi-Fi bisa diisi dari HP (hotspot "SIAGA-SETUP" terbuka sendiri bila Wi-Fi gagal, tersimpan di alat),
    kunci alat otomatis (dari ID chip, tidak perlu diisi/disalin), WIFI_SSID di konfigurasi.h jadi OPSIONAL (cadangan).
    Bunyi: 1x = Wi-Fi tersambung | 2x = dashboard menerima data | 3x = portal setup terbuka.
  (Sebelumnya) VERSI 5.0 - JARINGAN DIRAMPINGKAN (lurus): Wi-Fi HANYA dari konfigurasi.h. Dibuang: portal SIAGA-SETUP, 4 Wi-Fi tersimpan,
    pindai/ganti Wi-Fi dari dashboard, EEPROM Wi-Fi. Semua logika alat (sensor, filter, level, alarm, pompa, kalibrasi, MQTT) TIDAK berubah.
    Tanda tanpa Serial Monitor: LED berkedip = menyambung Wi-Fi | buzzer 1x = Wi-Fi tersambung | buzzer 2x = dashboard menerima data.
    Server dicari: SERVER_URL (bila diisi) -> siaran UDP -> alamat gateway (laptop sebagai hotspot).
  (Sebelumnya) VERSI 4.3 - buzzer 2x bila berhasil tersambung ke dashboard.
  (Sebelumnya) VERSI 4.2 - PERBAIKAN SAMBUNGAN WI-FI: selalu mencoba semua Wi-Fi dikenal (pindai hanya untuk urutan), sandi konfigurasi.h tidak lagi kalah oleh sandi lama, alasan gagal dicetak, pencarian server lebih tahan
  (Sebelumnya) VERSI 4.1 - WI-FI FLEKSIBEL: simpan sampai 4 Wi-Fi, pilih otomatis yang terkuat, portal \"SIAGA-SETUP\" terbuka sendiri di HP (captive) bila tak ada yang terlihat
  (Sebelumnya) VERSI 4.0 - SERVER DITEMUKAN OTOMATIS (tanpa alamat/IP, tanpa broker), kunci alat dipasangkan otomatis dari dashboard
  (Sebelumnya) VERSI 3.3 - THINWALL KOTAK 750 mL (kedalaman 7,5 cm, 1 cm air = 100 mL)
  (Sebelumnya) VERSI 3.1 - GANTI WI-FI TANPA COMPILE ULANG
  - Wi-Fi tersimpan di memori alat (EEPROM). konfigurasi.h hanya nilai AWAL (diisi sekali).
  - Ganti Wi-Fi: (a) dashboard > Koneksi > Wi-Fi alat (cari, pilih, sandi) saat alat online, atau
    (b) hotspot setup \"SIAGA-SETUP\" (muncul sendiri bila Wi-Fi putus 40 detik, atau kirim 'w' di Serial) lalu buka 192.168.4.1.
  - Wi-Fi baru baru DISIMPAN bila alat benar-benar tersambung (dari dashboard: sampai server membalas lewat broker).
    Bila gagal dalam 45 detik, alat kembali ke Wi-Fi lama otomatis. Serial 'x' = hapus Wi-Fi tersimpan.
  (Sebelumnya) VERSI 3.0 - ONLINE LEWAT MQTT + ISI SAMPAI TINGGI TARGET
  - PAKAI_MQTT 1 (konfigurasi.h): alat hanya perlu menjangkau broker MQTT (mis. HiveMQ Cloud), tanpa IP publik/port forwarding.
    PAKAI_MQTT 0: cara lama, HTTP langsung ke server. Isi data dan balasan server SAMA di kedua jalur.
  - Perintah dari dashboard: "isi sampai X cm" (atau level WASPADA/SIAGA/AWAS). Pompa berhenti SENDIRI di target.
    Tidak ada pompa buang: wadah dikosongkan MANUAL setelah demo, dan pompa tidak akan mengisi lagi tanpa perintah baru.
  - Koneksi/perintah putus -> pompa dimatikan (fail-safe), juga SEBELUM mencoba menyambung ulang ke broker.
  (Sebelumnya) VERSI 2.9 - KALIBRASI TINWALL
  - Tinggi air tidak pernah minus; bacaan mustahil ditolak (bukan dijadikan "air minus")
  - Penyaring lonjakan + penghalusan, zona nol, jendela jarak (lihat logika_maket.h)
  - Perintah Serial 'k' (tangki KOSONG): kalibrasi jarak dasar otomatis; 'p': uji relay 1,5 detik
  - Pompa lewat relay/MOSFET: atur RELAY_AKTIF_LOW (lihat bagian PIN POMPA)
  - Pompa berhenti bila air tidak naik (pompa kering / sensor tertutup)
  - Kredensial Wi-Fi/server/kunci dipindah ke konfigurasi.h (jangan dibagikan)

  PIN:
  D1 = TRIG
  D2 = ECHO (pembagi tegangan 1k/2k)
  D5 = LED
  D6 = BUZZER I/O (VCC modul WAJIB ke 3V3, GND ke GND)
  D7 = MOSFET POMPA

  STATUS:
  NORMAL  = LED OFF, BUZZER OFF
  WASPADA = LED berkedip 1000 ms, BUZZER 2700 Hz "tiiit" tiap 2 detik
  SIAGA   = LED + BUZZER bergantian 3100/2300 Hz tanpa jeda
  AWAS    = LED cepat + BUZZER sirene menyapu 2000-3500 Hz
*/

#include <Ticker.h>
#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <ESP8266WebServer.h>   // portal setup Wi-Fi dari HP (bawaan board ESP8266)
#include <DNSServer.h>          // membuat halaman setup terbuka otomatis di HP (captive portal)
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>
#include <EEPROM.h>
#include <WiFiUdp.h>          // cari server otomatis di Wi-Fi yang sama
#include "konfigurasi.h"      // WIFI_SSID, WIFI_PASS, DEVICE_KEY, DEVICE_ID, PAKAI_MQTT (MQTT_* hanya bila PAKAI_MQTT 1)

#ifndef PAKAI_MQTT
#define PAKAI_MQTT 0          // konfigurasi.h lama (tanpa MQTT): tetap pakai HTTP
#endif
#ifndef SERVER_URL
#define SERVER_URL ""   // opsional (konfigurasi.h): alamat tetap server bila pencarian otomatis gagal, mis. "http://192.168.1.5:3002"
#endif
#if PAKAI_MQTT
#include <PubSubClient.h>     // Arduino Library Manager: "PubSubClient" oleh Nick O'Leary (versi 2.8 atau lebih baru)
#endif

#ifdef FW_VERSION
#undef FW_VERSION   // konfigurasi.h lama memakai #define FW_VERSION; dipakai nama variabel di sini
#endif
const char* FW_VERSION = "5.1-mudah";

// =====================================================
// 2. KALIBRASI TINWALL
//    Wadah: thinwall kotak 750 mL, kedalaman dalam 7,5 cm (kapasitas penuh 750 mL).
//    Luas efektif = 750 mL / 7,5 cm = 100 cm2 -> 1 cm air = 100 mL (dinding thinwall miring, jadi dipakai luas rata-rata).
//    Sensor HC-SR04 di atas wadah, 12,5 cm dari DASAR.
//    Ukur jarak dasar yang tepat: tangki KOSONG lalu kirim 'k' di Serial Monitor
//    (atau tombol "Tangki kosong" di dashboard > Kalibrasi).
// =====================================================

const float D0_CM = 12.5;        // jarak sensor ke DASAR wadah kosong (cm) = 12,5 cm (skala 1: nilai dashboard = cm maket sebenarnya). Ukur tepatnya dengan kalibrasi 'Tangki kosong' (tombol k)
const float L0_CM = 0.0;
const float K_CAL = 1.0;

const float TANK_CM = 7.5;       // kedalaman dalam thinwall 750 mL (cm)
const float TINWALL_P_CM = 12.5; // panjang EFEKTIF (cm); P x L = 100 cm2 (luas rata-rata thinwall 750 mL)
const float TINWALL_L_CM = 8.0;  // lebar EFEKTIF (cm)
const float SKALA = 1.0;         // 1 cm maket = 1 cm di dashboard (kalibrasi langsung cm sebenarnya; dulu 20 = skala 1:20)

const float WASPADA_CM = 1.1;    // cm maket: NORMAL 0-1, WASPADA mulai 1,1 cm (~110 mL)
const float SIAGA_CM = 2.1;      // cm maket: SIAGA mulai 2,1 cm (~210 mL)
const float AWAS_CM = 3.6;       // cm maket: AWAS mulai 3,6 cm sampai 5 cm (~360 mL)

const float HIST_CM = 0.2;       // histeresis turun level (cm maket); dikecilkan dari 0,4 karena rentang level kini sempit (1 cm)

// Penyaring pembacaan (lihat logika_maket.h)
const float JARAK_MIN_CM = 2.0;      // batas dekat HC-SR04
const float D0_MAKS_CM = 40.0;       // batas atas jarak dasar yang masuk akal
const float MARGIN_CM = 1.0;         // toleransi jendela jarak
const float ZERO_BAND_CM = 0.25;     // di bawah ini = 0 (derau tangki kosong)
const float MAX_LONJAKAN_CM = 1.0;   // loncatan maksimum antar bacaan (1 dtk)
const float EMA_ALPHA = 0.6;         // penghalusan (0..1, makin kecil makin halus)
const int MAX_TOLAK = 3;             // bacaan lonjakan yang ditolak beruntun sebelum diikuti

#include "logika_maket.h"

// =====================================================
// 3. PENGAMAN POMPA
// =====================================================

const float PUMP_MAX_CM = 6.7;                    // berhenti sebelum meluap (bibir thinwall 7,5 cm) = ~670 mL
const unsigned long PUMP_MAX_MS = 120000UL;       // batas waktu satu kali jalan
const unsigned long PUMP_NO_RISE_MS = 25000UL;    // pompa nyala selama ini ...
const float PUMP_NO_RISE_CM = 0.25;               // ... tetapi air naik kurang dari ini = pompa kering/sensor tertutup
const bool DEMO_MODE = true;
// Pompa berhenti sedikit SEBELUM target (cm maket) karena air masih mengalir dari selang dan bacaan tersaring tertinggal ~1 detik.
// Bila air selalu berhenti LEBIH TINGGI dari target, isi 0.05 sampai 0.15. Hanya untuk target "cm", bukan target level.
const float PUMP_ANTISIPASI_CM = 0.0;

// =====================================================
// 4. PIN
// =====================================================

const uint8_t PIN_TRIG = D1;
const uint8_t PIN_ECHO = D2;
const uint8_t PIN_LED = D5;
const uint8_t PIN_BUZZER = D6;
const uint8_t PIN_PUMP = D7;

// Jenis penggerak pompa:
//  false = MOSFET atau relay AKTIF-HIGH (pin HIGH = pompa nyala)   <- wiring MOSFET sebelumnya
//  true  = modul relay AKTIF-LOW (pin LOW = relay nyala), yang paling umum untuk modul relay 1 kanal
// UJI SEBELUM MEMASANG SELANG/AIR: saat ESP baru menyala relay harus DIAM (tidak klik, lampu relay mati).
// Bila relay justru nyala saat seharusnya mati, ubah nilai ini. Kirim 'p' di Serial untuk uji relay 1,5 detik.
const bool RELAY_AKTIF_LOW = false;
inline void tulisPompa(bool on) { digitalWrite(PIN_PUMP, (on != RELAY_AKTIF_LOW) ? HIGH : LOW); }

// =====================================================
// 5. KALIBRASI EEPROM
// =====================================================

struct Cal {
  uint32_t magic;
  float base;
  float l0;
  float k;
  float skala;
  float w;
  float s;
  float a;
  float laju;
} cal;

const uint32_t CAL_MAGIC = 0x53494152;   // diubah agar kalibrasi lama (skala 1:20) di EEPROM tidak terbawa

void defaultCal() {
  cal = {
    CAL_MAGIC,
    D0_CM * SKALA,
    L0_CM,
    K_CAL,
    SKALA,
    WASPADA_CM * SKALA,
    SIAGA_CM * SKALA,
    AWAS_CM * SKALA,
    100000.0f
  };
}

void loadCal() {
  EEPROM.begin(512);   // Cal di alamat 0
  EEPROM.get(0, cal);

  bool valid =
    cal.magic == CAL_MAGIC &&
    cal.base > 0.0f &&
    cal.l0 >= 0.0f &&
    cal.k > 0.0f &&
    cal.skala > 0.0f &&
    cal.w < cal.s &&
    cal.s < cal.a &&
    kalibrasiMasukAkal(cal.base, cal.skala, cal.a, TANK_CM, JARAK_MIN_CM, D0_MAKS_CM);

  if (!valid) {
    defaultCal();
  }
}

void saveCal() {
  Cal old;
  EEPROM.get(0, old);
  if (memcmp(&old, &cal, sizeof(Cal)) != 0) {
    EEPROM.put(0, cal);
    EEPROM.commit();
  }
}

float thD0() { return cal.base / cal.skala; }
float thW()  { return cal.w / cal.skala; }
float thS()  { return cal.s / cal.skala; }
float thA()  { return cal.a / cal.skala; }

GeomMaket geom() {
  GeomMaket g;
  g.d0 = thD0();
  g.tinggi = TANK_CM;
  g.margin = MARGIN_CM;
  g.minJarak = JARAK_MIN_CM;
  g.zeroBand = ZERO_BAND_CM;
  g.maxLonjakan = MAX_LONJAKAN_CM;
  return g;
}

unsigned long lastServerRx = 0;       // kapan terakhir menerima balasan server (HTTP atau MQTT)
unsigned long lastOkMs = 0;           // kapan terakhir server menerima data

// =====================================================
// 6. STATUS SISTEM
// =====================================================

enum Status { NORMAL = 0, WASPADA = 1, SIAGA = 2, AWAS = 3 };
const char* STATUS_TXT[] = { "NORMAL", "WASPADA", "SIAGA", "AWAS" };
Status status = NORMAL;

// =====================================================
// 7. VARIABEL SENSOR
// =====================================================

float distanceCm = 0.0f;
float level = 0.0f;   // Tinggi tersaring (cm maket), selalu 0..TANK_CM
FilterLevel filt;     // penyaring lonjakan + penghalusan (logika_maket.h)
bool cfgDitolak = false;   // konfigurasi server ditolak karena tidak cocok dengan tinwall
bool calPush = false;      // beri tahu server bahwa dasar baru baru saja dikalibrasi di alat

bool sensorOk = false;
bool sensorFault = false;
int sensorErrCount = 0;

// =====================================================
// 8. VARIABEL POMPA
// =====================================================

enum PumpMode { PUMP_OFF = 0, PUMP_MANUAL = 1, PUMP_TARGET = 2 };
PumpMode pumpMode = PUMP_OFF;
int targetLvl = 0;
float targetFieldM = 0.0f;
float targetMaketCm = 0.0f;
bool targetDone = false;
String lastCmdSig = "";

bool pumpRunning = false;
bool pumpLockout = false;
unsigned long pumpStart = 0;
float pumpLevel0 = 0.0f;   // tinggi saat pompa dinyalakan (untuk deteksi pompa kering)

// =====================================================
// 9. VARIABEL WAKTU
// =====================================================

unsigned long lastMeasure = 0;
unsigned long lastSend = 0;
unsigned long lastHist = 0;
unsigned long lastWifiTry = 0;
unsigned long lastBeep = 0;

bool beepState = false;
bool sendNow = false;
bool buzzerPlaying = false; // Penanda fungsi buzzer

// =====================================================
// 10. RIWAYAT SENSOR
// =====================================================

float hist[12];
int histIdx = 0;
int histCount = 0;
float rateCm = 0.0f;
int failCount = 0;

// =====================================================
// 11. VARIABEL ALARM FADING
// =====================================================

bool alarmFadeActive = false;
unsigned long alarmFadeStart = 0;
const unsigned long ALARM_FADE_DURATION = 1500UL;

Status fadeFromStatus = NORMAL;
Status fadeToStatus = NORMAL;

// =====================================================
// 12. KONEKSI HTTP
// =====================================================

WiFiClientSecure secureClient;
WiFiClient plainClient;

// ---------------- Cari server otomatis (UDP) ----------------
// Alat menyiarkan "SIAGA?" ke port 3003; server (JALANKAN.bat) menjawab "SIAGA|port|nama".
// Tidak perlu mengisi alamat/IP laptop; bila IP laptop berubah, alat mencari ulang sendiri.
String serverUrl = "";
unsigned long lastCari = 0;
int httpGagal = 0;
const uint16_t PORT_CARI = 3003;
const uint16_t PORT_SERVER = 3002;   // port bawaan server (JALANKAN.bat)

bool temukanServer() {
  if (SERVER_URL[0]) { serverUrl = SERVER_URL; return true; }   // alamat tetap dari konfigurasi.h
  WiFiUDP udp;
  if (!udp.begin(0)) return false;
  const char* q = "SIAGA?";
  IPAddress bc((uint32_t)WiFi.localIP() | ~(uint32_t)WiFi.subnetMask());
  IPAddress semua(255, 255, 255, 255);
  unsigned long t0 = millis();
  unsigned long kirimTerakhir = 0;
  int terkirim = 0;
  while (millis() - t0 < 2500UL) {
    // Siaran UDP sering hilang di Wi-Fi: kirim ulang 3x (tiap ~800 ms) selama menunggu
    if (terkirim < 3 && (terkirim == 0 || millis() - kirimTerakhir >= 800UL)) {
      udp.beginPacket(bc, PORT_CARI);   udp.write((const uint8_t*)q, 6); udp.endPacket();
      udp.beginPacket(semua, PORT_CARI); udp.write((const uint8_t*)q, 6); udp.endPacket();
      kirimTerakhir = millis();
      terkirim++;
    }
    int n = udp.parsePacket();
    if (n > 0) {
      char b[48];
      int l = udp.read(b, sizeof(b) - 1);
      if (l > 6) {
        b[l] = 0;
        if (strncmp(b, "SIAGA|", 6) == 0) {
          int port = atoi(b + 6);
          if (port <= 0 || port > 65535) port = 3002;
          serverUrl = String("http://") + udp.remoteIP().toString() + ":" + String(port);
          udp.stop();
          return true;
        }
      }
    }
    delay(10);
    yield();
  }
  udp.stop();
  // Cadangan: alamat gateway Wi-Fi (bila laptop menjadi hotspot, mis. Windows Mobile Hotspot 192.168.137.1)
  IPAddress gw = WiFi.gatewayIP();
  if (gw != IPAddress(0, 0, 0, 0)) {
    WiFiClient c;
    c.setTimeout(1500);
    if (c.connect(gw, PORT_SERVER)) {
      c.stop();
      serverUrl = String("http://") + gw.toString() + ":" + String(PORT_SERVER);
      return true;
    }
  }
  return false;
}

// =====================================================
// 13. BUZZER (LOW-LEVEL TRIGGER SAFE)
// =====================================================

void startBuzzer(unsigned int freq) {
  tone(PIN_BUZZER, freq);
  buzzerPlaying = true;
}

void silenceBuzzer() {
  if (buzzerPlaying) {
    noTone(PIN_BUZZER);
    buzzerPlaying = false;
  }
  digitalWrite(PIN_BUZZER, HIGH);  // Tahan HIGH agar modul mati total
}

// =====================================================
// 14. SENSOR HC-SR04
// =====================================================

float readDistanceCm() {
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(5);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);

  unsigned long us = pulseIn(PIN_ECHO, HIGH, 35000UL);
  if (us == 0) return -1.0f;

  float cm = (float)us * 0.0343f / 2.0f;
  if (cm < 2.0f || cm > 400.0f) return -1.0f;

  return cm;
}

// =====================================================
// 15. MEDIAN SENSOR
// =====================================================

float readMedianCm() {
  const int N = 5;
  float v[N];
  int n = 0;

  for (int i = 0; i < N; i++) {
    float d = readDistanceCm();
    if (d >= 2.0f && d <= 400.0f) {
      v[n++] = d;
    }
    delay(45);
    yield();
  }

  if (n < 3) return -1.0f;

  for (int i = 1; i < n; i++) {
    float key = v[i];
    int j = i - 1;
    while (j >= 0 && v[j] > key) {
      v[j + 1] = v[j];
      j--;
    }
    v[j + 1] = key;
  }

  return v[n / 2];
}

// =====================================================
// 16. UPDATE STATUS
// =====================================================

void updateStatus(float lv) {
  Status old = status;
  float T[3] = { thW(), thS(), thA() };

  int up = lv >= T[2] ? 3 : lv >= T[1] ? 2 : lv >= T[0] ? 1 : 0;
  float ratePerHour = rateCm * cal.skala * 60.0f;

  if (histCount == 12 && ratePerHour >= cal.laju && lv * cal.skala >= cal.w) {
    up = 3;
  }

  int keep = 0;
  for (int L = 3; L >= 1; L--) {
    if (lv >= T[L - 1] - HIST_CM) {
      keep = L;
      break;
    }
  }

  if (up > (int)status) {
    status = (Status)up;
  } else if (keep < (int)status) {
    status = (Status)keep;
  }

  if (status != old) {
    sendNow = true;
    Serial.printf("Status berubah: %s -> %s\n", STATUS_TXT[old], STATUS_TXT[status]);

    if ((int)status < (int)old) {
      // Menurun: fading jika status sebelumnya SIAGA atau AWAS
      if (old >= SIAGA) {
        fadeFromStatus = old;
        fadeToStatus = status;
        alarmFadeActive = true;
        alarmFadeStart = millis();
        beepState = false;
      } else {
        alarmFadeActive = false;
        beepState = false;
        silenceBuzzer();
      }
    } else {
      // Meningkat
      alarmFadeActive = false;
      beepState = false;
      silenceBuzzer();
      lastBeep = millis();
    }
  }
}

// Pola buzzer PASIF, digerakkan Ticker agar irama tidak terpotong saat membaca sensor / mengirim data.
// Ubah angka Hz bila buzzer Anda lebih nyaring di nada lain.
Ticker buzzerTicker;
const unsigned int HZ_KERAS = 2500;   // ganti dengan nada paling nyaring hasil tes_nada_buzzer
void polaBuzzer() {
  static uint16_t t = 0; static unsigned int hzLama = 0;
  t++;
  if (alarmFadeActive || status == NORMAL) return;
  unsigned int hz = 0;
  if (status == SIAGA)     hz = (t % 10 < 3) ? HZ_KERAS : 0;   // tit ..... tit (lambat, tiap 1 detik)
  else if (status == AWAS) hz = (t % 2 == 0) ? HZ_KERAS : 0;    // tit-tit-tit (cepat, tiap 0,2 detik)
  // WASPADA: hz tetap 0, hanya lampu
  if (hz == 0) silenceBuzzer();
  else if (!buzzerPlaying || hz != hzLama) startBuzzer(hz);
  hzLama = hz;
}

// =====================================================
// 17. ALARM FADING & LED
// =====================================================

void handleAlarm() {
  unsigned long n = millis();

  // -------------------------------------------------
  // MODE FADING
  // -------------------------------------------------
  if (alarmFadeActive) {
    unsigned long elapsed = n - alarmFadeStart;
    float progress = (float)elapsed / ALARM_FADE_DURATION;

    if (progress >= 1.0f) {
      alarmFadeActive = false;
      beepState = false;
      silenceBuzzer();
      analogWrite(PIN_LED, 0);
      digitalWrite(PIN_LED, LOW);
      lastBeep = n;
      return;
    }

    float intensity = 1.0f - progress;
    int brightness = (int)(1023.0f * intensity);
    analogWrite(PIN_LED, brightness);

    unsigned long cycle = 150UL;
    unsigned long onDuration = (unsigned long)(100.0f * intensity);
    unsigned long position = elapsed % cycle;

    if (position < onDuration && onDuration > 0 && status != WASPADA) {
      if (!beepState) {
        beepState = true;
        startBuzzer(HZ_KERAS);
      }
    } else {
      if (beepState) {
        beepState = false;
        silenceBuzzer();
      }
    }
    return;
  }

  // -------------------------------------------------
  // NORMAL
  // -------------------------------------------------
  if (status == NORMAL) {
    beepState = false;
    analogWrite(PIN_LED, 0);
    digitalWrite(PIN_LED, LOW);
    silenceBuzzer();
    lastBeep = n;
  }
  // -------------------------------------------------
  // WASPADA
  // -------------------------------------------------
  else {   // bunyi diatur polaBuzzer(); di sini hanya kedip LED
    unsigned long jeda = status == WASPADA ? 1000UL : status == SIAGA ? 400UL : 150UL;
    if (n - lastBeep >= jeda) {
      lastBeep = n;
      beepState = !beepState;
      digitalWrite(PIN_LED, beepState);
    }
  }
}

// =====================================================
// 18. POMPA
// =====================================================

void setPump(bool on) {
  if (pumpRunning == on) return;
  pumpRunning = on;
  tulisPompa(on);
  if (on) { pumpStart = millis(); pumpLevel0 = level; }
  sendNow = true;
  Serial.println(on ? "Pompa: ON" : "Pompa: OFF");
}

float computeTargetMaketCm() {
  if (targetFieldM > 0.0f) {
    float t = (targetFieldM * 100.0f) / cal.skala - PUMP_ANTISIPASI_CM;
    return t < 0.1f ? 0.1f : t;
  }
  if (targetLvl == 1) return thW() + 0.2f;
  if (targetLvl == 2) return thS() + 0.2f;
  if (targetLvl == 3) return thA() + 0.2f;
  return 0.0f;
}

void handlePump() {
  if (pumpMode == PUMP_OFF) {
    pumpLockout = false;
    targetDone = false;
    setPump(false);
    return;
  }

  // Gunakan level yang dipotong untuk pengaman fisik
  float safeLevel = level < 0.0f ? 0.0f : (level > TANK_CM ? TANK_CM : level);
  bool safe = !pumpLockout && sensorOk && !sensorFault && (safeLevel < PUMP_MAX_CM);

  if (!safe) {
    if (pumpRunning) {
      setPump(false);
      pumpLockout = true;
      Serial.println(F("Pompa berhenti: batas aman tangki / sensor tercapai"));
    }
    return;
  }

  if (pumpRunning && millis() - pumpStart >= PUMP_MAX_MS) {
    setPump(false);
    pumpLockout = true;
    Serial.println(F("Pompa berhenti: batas waktu maksimal tercapai"));
    return;
  }

  // Pompa kering / sensor tertutup: pompa nyala cukup lama tetapi air tidak naik
  if (pumpRunning && millis() - pumpStart >= PUMP_NO_RISE_MS && (safeLevel - pumpLevel0) < PUMP_NO_RISE_CM) {
    setPump(false);
    pumpLockout = true;
    Serial.println(F("Pompa berhenti: air tidak naik (cek air di penampung, selang, atau sensor tertutup)"));
    return;
  }

  if (pumpMode == PUMP_MANUAL) {
    setPump(true);
  } else if (pumpMode == PUMP_TARGET) {
    targetMaketCm = computeTargetMaketCm();
    if (targetMaketCm <= 0.0f || targetDone) {
      setPump(false);
      return;
    }

    if (safeLevel < targetMaketCm) {
      setPump(true);
    } else {
      setPump(false);
      targetDone = true;
      Serial.printf("Target tercapai: %.1f cm\n", safeLevel);
    }
  }
}

// =====================================================
// 18b. KALIBRASI DASAR (tangki KOSONG) LEWAT SERIAL: kirim 'k'
// =====================================================

void kalibrasiDasarSerial() {
  if (pumpRunning) {
    Serial.println(F("Kalibrasi dibatalkan: matikan pompa dulu."));
    return;
  }
  Serial.println(F("Kalibrasi dasar: pastikan tangki KOSONG dan sensor tidak bergeser..."));
  float v[3];
  int n = 0;
  for (int i = 0; i < 3; i++) {
    float d = readMedianCm();
    if (d > 0.0f) v[n++] = d;
    delay(100);
    yield();
  }
  if (n < 3) {
    Serial.println(F("Gagal: sensor tidak terbaca stabil. Periksa kabel/posisi."));
    return;
  }
  for (int i = 1; i < 3; i++) {   // urutkan 3 nilai
    float key = v[i];
    int j = i - 1;
    while (j >= 0 && v[j] > key) { v[j + 1] = v[j]; j--; }
    v[j + 1] = key;
  }
  float med = v[1];
  float spread = v[2] - v[0];
  if (spread > 0.6f) {
    Serial.printf("Gagal: bacaan belum stabil (selisih %.2f cm). Tunggu air tenang, coba lagi.\n", spread);
    return;
  }
  if (med < TANK_CM + JARAK_MIN_CM || med > D0_MAKS_CM) {
    Serial.printf("Gagal: %.2f cm tidak masuk akal (harus %.1f - %.1f cm). Cek posisi sensor.\n",
                  med, TANK_CM + JARAK_MIN_CM, D0_MAKS_CM);
    return;
  }
  cal.base = med * cal.skala;
  saveCal();
  resetFilter(filt);
  calPush = true;      // kabari server agar memakai dasar yang sama
  sendNow = true;
  Serial.printf("Jarak dasar disimpan: %.2f cm (selisih %.2f cm). Server akan ikut menyesuaikan.\n", med, spread);
}

// =====================================================
// 18c. UJI RELAY LEWAT SERIAL: kirim 'p' (tanpa air/selang)
// =====================================================

void ujiRelaySerial() {
  if (pumpRunning) {
    Serial.println(F("Uji relay dibatalkan: pompa sedang berjalan."));
    return;
  }
  Serial.println(F("Uji relay: ON selama 1,5 detik (harus terdengar klik dan lampu relay menyala)..."));
  tulisPompa(true);
  unsigned long t0 = millis();
  while (millis() - t0 < 1500UL) { delay(10); yield(); }
  tulisPompa(false);
  Serial.println(F("Uji relay selesai: OFF. Bila relay malah menyala saat OFF, ubah RELAY_AKTIF_LOW."));
}

// =====================================================
// 19. WIFI: Wi-Fi tersimpan di alat (dari portal HP) + cadangan dari konfigurasi.h
// =====================================================
// Urutan saat menyala: (1) Wi-Fi yang tersimpan lewat portal HP, (2) WIFI_SSID di konfigurasi.h bila diisi.
// Bila keduanya gagal / kosong: hotspot "SIAGA-SETUP" terbuka (3x bip). Sambungkan HP, pilih Wi-Fi, simpan. TANPA compile ulang.

unsigned long wifiMulaiMs = 0, wifiPutusSejak = 0;
int wifiGagalBeruntun = 0;

struct WifiSimpan {
  uint32_t magic;
  char ssid[33];
  char pass[65];
};
static_assert(sizeof(Cal) <= 64, "Cal terlalu besar: bertabrakan dengan Wi-Fi tersimpan di EEPROM alamat 64");
const uint32_t WIFI_MAGIC = 0x57494631UL;   // "WIF1"
const int WIFI_OFS = 64;
WifiSimpan wsave;
bool wifiTersimpan = false;
bool wifiPakaiSimpan = false;

const char* kSS[2];
const char* kPP[2];
int kN = 0;
int kIdx = 0;

void loadWifiSimpan() {
  EEPROM.get(WIFI_OFS, wsave);
  wifiTersimpan = (wsave.magic == WIFI_MAGIC) && wsave.ssid[0];
  if (!wifiTersimpan) memset(&wsave, 0, sizeof(wsave));
  wsave.ssid[32] = 0;
  wsave.pass[64] = 0;
}

void saveWifiSimpan(const String& ss, const String& pw) {
  memset(&wsave, 0, sizeof(wsave));
  wsave.magic = WIFI_MAGIC;
  strlcpy(wsave.ssid, ss.c_str(), sizeof(wsave.ssid));
  strlcpy(wsave.pass, pw.c_str(), sizeof(wsave.pass));
  EEPROM.put(WIFI_OFS, wsave);
  EEPROM.commit();
}

// Hapus SEMUA data di dalam alat: Wi-Fi tersimpan, kalibrasi, dan sisa konfigurasi Wi-Fi di chip. Alat restart dari nol.
void resetTotalAlat() {
  Serial.println(F("RESET TOTAL: menghapus semua data alat..."));
  tulisPompa(false);   // pastikan pompa mati
  for (int i = 0; i < 512; i++) EEPROM.write(i, 0xFF);
  EEPROM.commit();
  WiFi.persistent(true);
  WiFi.disconnect(true);
  WiFi.mode(WIFI_OFF);
  ESP.eraseConfig();
  Serial.println(F("Selesai. Alat restart; Wi-Fi dan kalibrasi kembali ke bawaan."));
  delay(500);
  ESP.restart();
}

void hapusWifiSimpan() {
  memset(&wsave, 0, sizeof(wsave));
  EEPROM.put(WIFI_OFS, wsave);
  EEPROM.commit();
  wifiTersimpan = false;
}

// Daftar Wi-Fi yang dicoba: tersimpan dulu, lalu konfigurasi.h (bila diisi dan berbeda).
void bangunKandidat() {
  kN = 0;
  if (wifiTersimpan) { kSS[kN] = wsave.ssid; kPP[kN] = wsave.pass; kN++; }
  bool kosong = !WIFI_SSID[0] || strcmp(WIFI_SSID, "NAMA_WIFI") == 0;
  bool sama = wifiTersimpan && strcmp(WIFI_SSID, wsave.ssid) == 0 && strcmp(WIFI_PASS, wsave.pass) == 0;
  if (!kosong && !sama) { kSS[kN] = WIFI_SSID; kPP[kN] = WIFI_PASS; kN++; }
  if (kIdx >= kN) kIdx = 0;
}

// Kunci alat otomatis (unik per alat, tetap sama tiap menyala). Server memasangkannya sendiri.
String kunciAlat() {
  return String("siaga-") + String(ESP.getChipId(), HEX);
}

void tunggu(unsigned long ms) {
  unsigned long t = millis();
  while (millis() - t < ms) { delay(5); yield(); }
}

// Bunyi pendek penanda (tanpa Serial Monitor). Dilewati saat alarm SIAGA/AWAS atau pompa aktif.
void bip(int kali) {
  if (pumpRunning || buzzerPlaying || status != NORMAL) return;
  for (int i = 0; i < kali; i++) {
    tone(PIN_BUZZER, 2000);
    tunggu(150);
    noTone(PIN_BUZZER);
    digitalWrite(PIN_BUZZER, HIGH);   // modul low-level: HIGH = mati
    tunggu(130);
  }
}

// Buzzer 2x: dashboard menerima data pertama kali, dan setiap kembali tersambung setelah putus > 30 detik.
void bipTersambung() {
  bip(2);
  Serial.println(F("TERSAMBUNG ke dashboard (buzzer 2x)."));
}

const char* wifiStatusTeks(int st) {
  switch (st) {
    case WL_NO_SSID_AVAIL:  return "Wi-Fi TIDAK TERLIHAT (nama salah, terlalu jauh, atau band 5 GHz: ESP8266 hanya bisa 2,4 GHz)";
    case WL_CONNECT_FAILED: return "DITOLAK router (sandi salah, keamanan WPA3-saja, atau filter MAC)";
    case WL_WRONG_PASSWORD: return "SANDI SALAH";
    case WL_IDLE_STATUS:    return "router belum menjawab (sinyal lemah / router sibuk)";
    case WL_DISCONNECTED:   return "belum tersambung (sinyal lemah, atau sandi salah)";
    default:                return "belum tersambung";
  }
}

// Mulai (ulang) menyambung ke kandidat kIdx. resetRadio = matikan radio dulu (membersihkan keadaan macet).
void wifiMulai(bool resetRadio) {
  if (kN == 0) return;
  WiFi.persistent(false);   // jangan tulis ke flash
  if (resetRadio) {
    WiFi.disconnect(true);
    WiFi.mode(WIFI_OFF);
    tunggu(300);
  }
  WiFi.mode(WIFI_STA);
  WiFi.setSleepMode(WIFI_NONE_SLEEP);
  WiFi.setAutoReconnect(true);
  WiFi.begin(kSS[kIdx], kPP[kIdx]);
  wifiMulaiMs = millis();
}

// Hanya mencetak keterangan (tidak mengubah keputusan apa pun): apakah Wi-Fi terlihat dan seberapa kuat.
void wifiDiagnosa() {
  if (kN == 0) return;
  int st = WiFi.status();
  Serial.printf("Wi-Fi \"%s\": %s (kode %d)\n", kSS[kIdx], wifiStatusTeks(st), st);
  int n = WiFi.scanNetworks();
  bool ada = false;
  Serial.printf("Pindai: %d jaringan terlihat\n", n < 0 ? 0 : n);
  for (int k = 0; k < n; k++) {
    bool sama = WiFi.SSID(k) == String(kSS[kIdx]);
    if (sama) ada = true;
    if (k < 10 || sama) {
      Serial.printf("  %s%-24s %4d dBm  kanal %2d  %s\n", sama ? "> " : "  ", WiFi.SSID(k).c_str(), (int)WiFi.RSSI(k),
                    (int)WiFi.channel(k), WiFi.encryptionType(k) == ENC_TYPE_NONE ? "terbuka" : "terkunci");
    }
  }
  if (!ada) Serial.println(F("  -> Wi-Fi ini TIDAK terlihat. Cek nama (huruf besar/kecil, spasi), jarak, dan pastikan 2,4 GHz."));
  WiFi.scanDelete();
}

// ---------- Portal setup (hanya terbuka bila Wi-Fi gagal) ----------
ESP8266WebServer web(80);
DNSServer dnsPortal;
bool portalOn = false;
unsigned long portalSejak = 0;
String portalDaftar;

String htmlEsc(const String& x) {
  String o;
  o.reserve(x.length() + 8);
  for (unsigned int i = 0; i < x.length(); i++) {
    char c = x[i];
    if (c == '&') o += "&amp;";
    else if (c == '<') o += "&lt;";
    else if (c == '>') o += "&gt;";
    else if (c == '"') o += "&quot;";
    else if (c == '\'') o += "&#39;";
    else o += c;
  }
  return o;
}

// Pindai Wi-Fi sekitar, simpan sebagai daftar <option> (terkuat dulu, tanpa duplikat).
void portalScan() {
  portalDaftar = "";
  int n = WiFi.scanNetworks();
  if (n <= 0) { WiFi.scanDelete(); return; }
  if (n > 30) n = 30;
  int idx[30];
  for (int i = 0; i < n; i++) idx[i] = i;
  for (int i = 1; i < n; i++) {
    int v = idx[i], j = i - 1;
    while (j >= 0 && WiFi.RSSI(idx[j]) < WiFi.RSSI(v)) { idx[j + 1] = idx[j]; j--; }
    idx[j + 1] = v;
  }
  String sudah = "|";
  for (int i = 0; i < n; i++) {
    String sd = WiFi.SSID(idx[i]);
    if (!sd.length() || sudah.indexOf("|" + sd + "|") >= 0) continue;
    sudah += sd + "|";
    portalDaftar += "<option value=\"" + htmlEsc(sd) + "\">" + htmlEsc(sd) + " (" + String((int)WiFi.RSSI(idx[i])) + " dBm)</option>";
  }
  WiFi.scanDelete();
}

void portalAlihkan() {
  web.sendHeader("Location", "http://192.168.4.1/", true);
  web.send(302, "text/plain", "");
}

void portalHalaman() {
  String h;
  h.reserve(2800);
  h += R"rawliteral(<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KAWASPADA</title>
<style>body{font-family:system-ui,sans-serif;margin:0;background:#0f172a;color:#e2e8f0}main{max-width:420px;margin:0 auto;padding:20px}h1{font-size:22px}label{display:block;margin:14px 0 4px;font-size:14px;color:#94a3b8}select,input{width:100%;box-sizing:border-box;padding:14px;font-size:17px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#fff}button{width:100%;margin-top:18px;padding:16px;font-size:18px;font-weight:700;border:0;border-radius:10px;background:#22c55e;color:#04210f}a{color:#7dd3fc}p{color:#94a3b8;font-size:14px}</style></head>
<body><main><h1>Hubungkan alat ke Wi-Fi</h1><p>Pilih Wi-Fi 2,4 GHz yang sama dengan laptop dashboard.</p>
<form method="post" action="/simpan"><label>Pilih Wi-Fi</label><select onchange="document.getElementById('s').value=this.value"><option value="">-- pilih --</option>)rawliteral";
  h += portalDaftar;
  h += R"rawliteral(</select><label>atau ketik nama Wi-Fi</label><input id="s" name="s" maxlength="32" autocomplete="off" autocapitalize="none"><label>Sandi Wi-Fi (kosongkan bila terbuka)</label><input name="p" type="password" maxlength="64" autocomplete="off"><button type="submit">Simpan &amp; sambungkan</button></form><p><a href="/cari">Cari ulang Wi-Fi</a></p></main></body></html>)rawliteral";
  web.send(200, "text/html", h);
}

void portalCari() {
  portalScan();
  portalAlihkan();
}

void portalSimpan() {
  String ss = web.arg("s"), pw = web.arg("p");
  ss.trim();
  const char* kepala = "<!doctype html><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><body style=\"font-family:system-ui,sans-serif;padding:24px;background:#0f172a;color:#e2e8f0\">";
  if (!ss.length() || ss.length() > 32 || pw.length() > 64) {
    web.send(200, "text/html", String(kepala) + "<h2>Nama Wi-Fi kosong atau tidak valid</h2><p><a style=\"color:#7dd3fc\" href=\"/\">Kembali</a></p>");
    return;
  }
  saveWifiSimpan(ss, pw);
  web.send(200, "text/html", String(kepala) + "<h2>Tersimpan</h2><p>Alat restart dan menyambung ke <b>" + htmlEsc(ss) +
           "</b>.</p><p>Buzzer 1x = Wi-Fi tersambung. Buzzer 2x = dashboard menerima data. Hotspot SIAGA-SETUP akan hilang.</p>");
  Serial.printf("Wi-Fi disimpan: \"%s\". Restart...\n", ss.c_str());
  tunggu(1500);
  ESP.restart();
}

void portalMulai() {
  if (portalOn) return;
  Serial.println(F("PORTAL SETUP: Wi-Fi belum tersambung. Hotspot \"SIAGA-SETUP\" dibuka."));
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.disconnect();
  tunggu(100);
  portalScan();                       // pindai dulu (sebelum hotspot menyala)
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAP("SIAGA-SETUP");         // terbuka (tanpa sandi) agar cepat; hanya menyala saat Wi-Fi gagal
  tunggu(200);
  dnsPortal.start(53, "*", WiFi.softAPIP());
  web.on("/", portalHalaman);
  web.on("/cari", portalCari);
  web.on("/simpan", HTTP_POST, portalSimpan);
  web.onNotFound(portalAlihkan);      // /generate_204, /hotspot-detect.html, dll: membuka halaman setup otomatis di HP
  web.begin();
  portalOn = true;
  portalSejak = millis();
  Serial.println(F("  Sambungkan HP ke Wi-Fi \"SIAGA-SETUP\" (halaman terbuka sendiri, atau buka http://192.168.4.1)."));
  bip(3);                             // 3x bip = portal setup terbuka
}

void portalJalan() {
  if (!portalOn) return;
  dnsPortal.processNextRequest();
  web.handleClient();
  // Tidak ada yang mengisi dalam 4 menit: restart agar mencoba Wi-Fi lagi (mis. router baru menyala)
  if (!pumpRunning && millis() - portalSejak > 240000UL) {
    Serial.println(F("Portal 4 menit tanpa pengisian: alat restart untuk mencoba Wi-Fi lagi."));
    delay(200);
    ESP.restart();
  }
}

// Dipanggil saat menyala: 2 ronde, tiap Wi-Fi 18 detik. LED berkedip selama menyambung. Gagal -> portal.
bool connectWifi() {
  bangunKandidat();
  if (kN == 0) {
    Serial.println(F("Belum ada Wi-Fi tersimpan dan konfigurasi.h kosong."));
    return false;
  }
  for (int ronde = 1; ronde <= 2; ronde++) {
    for (int i = 0; i < kN; i++) {
      kIdx = i;
      Serial.printf("Wi-Fi: menyambung ke \"%s\"%s ", kSS[i], (wifiTersimpan && i == 0) ? " (tersimpan di alat)" : " (konfigurasi.h)");
      wifiMulai(ronde > 1 || i > 0);
      unsigned long t = millis();
      while (WiFi.status() != WL_CONNECTED && millis() - t < 18000UL) {
        digitalWrite(PIN_LED, !digitalRead(PIN_LED));
        tunggu(250);
        Serial.print(".");
        int st = WiFi.status();
        if (st == WL_WRONG_PASSWORD) break;
        if (st == WL_NO_SSID_AVAIL && millis() - t > 8000UL) break;
      }
      if (WiFi.status() == WL_CONNECTED) {
        digitalWrite(PIN_LED, LOW);
        wifiPakaiSimpan = wifiTersimpan && i == 0;
        Serial.printf("\nWi-Fi TERSAMBUNG: IP %s | gateway %s | sinyal %d dBm | kanal %d\n", WiFi.localIP().toString().c_str(),
                      WiFi.gatewayIP().toString().c_str(), (int)WiFi.RSSI(), (int)WiFi.channel());
        return true;
      }
      Serial.println();
      wifiDiagnosa();
    }
    if (ronde == 1) Serial.println(F("Semua Wi-Fi gagal, mengulang sekali dengan radio di-reset..."));
  }
  digitalWrite(PIN_LED, LOW);
  Serial.println(F("Wi-Fi BELUM tersambung (cek pesan di atas)."));
  return false;
}

// Dipanggil tiap putaran loop: bila putus, mulai ulang tiap 25 detik bergantian antar Wi-Fi; setelah 2 menit buka portal.
void wifiJaga() {
  unsigned long ms = millis();
  if (portalOn) return;
  if (WiFi.status() == WL_CONNECTED) {
    if (wifiPutusSejak) {
      wifiPutusSejak = 0;
      wifiGagalBeruntun = 0;
      Serial.printf("Wi-Fi tersambung, IP %s\n", WiFi.localIP().toString().c_str());
      bip(1);
    }
    return;
  }
  if (!wifiPutusSejak) {
    wifiPutusSejak = ms ? ms : 1;
    wifiMulaiMs = ms;
    Serial.println(F("Wi-Fi putus. Menyambung ulang..."));
  }
  if (ms - wifiMulaiMs > 25000UL) {
    wifiGagalBeruntun++;
    Serial.printf("Wi-Fi belum tersambung (%s). Percobaan ulang #%d\n", wifiStatusTeks(WiFi.status()), wifiGagalBeruntun);
    if (kN > 1) kIdx = (kIdx + 1) % kN;
    if (!pumpRunning && wifiGagalBeruntun % 3 == 1) wifiDiagnosa();
    wifiMulai(wifiGagalBeruntun % 2 == 0);
  }
  if (!pumpRunning && ms - wifiPutusSejak > 120000UL) portalMulai();
}

// =====================================================
// 20. KONFIGURASI SERVER
// =====================================================

void applyServerCfg(JsonObject c) {
  Cal n = cal;
  n.base = c["base"] | cal.base;
  n.l0 = c["l0"] | cal.l0;
  n.k = c["k"] | cal.k;
  n.skala = c["skala"] | cal.skala;
  n.w = c["waspada"] | cal.w;
  n.s = c["siaga"] | cal.s;
  n.a = c["awas"] | cal.a;
  n.laju = c["laju"] | cal.laju;

  bool valid =
    n.base > 0.0f &&
    n.l0 >= 0.0f &&
    n.k > 0.0f &&
    n.skala > 0.0f &&
    n.w < n.s &&
    n.s < n.a;

  bool masukAkal = kalibrasiMasukAkal(n.base, n.skala, n.a, TANK_CM, JARAK_MIN_CM, D0_MAKS_CM);

  if (valid && !masukAkal) {
    if (!cfgDitolak) {
      Serial.println(F("Konfigurasi server DITOLAK: dasar/ambang AWAS tidak cocok dengan tinwall 7,5 cm."));
      Serial.println(F("Di dashboard > Kalibrasi klik preset 'Maket tinwall' lalu Simpan."));
    }
    cfgDitolak = true;
  } else if (valid) {
    cfgDitolak = false;
    if (fabsf(n.base - cal.base) > 0.01f) resetFilter(filt);
    bool berubah = memcmp(&n, &cal, sizeof(Cal)) != 0;
    cal = n;
    if (berubah) saveCal();   // tulis flash hanya bila ada perubahan (hemat umur flash)
  }
}

// =====================================================
// 21. PERINTAH POMPA SERVER
// =====================================================

void parsePumpCommand(JsonDocument& r) {
  const char* modeStr = r["pump_mode"] | "";
  int rawPump = r["pump"] | 0;
  int newTargetLvl = r["target_lvl"] | 0;
  float newTargetM = r["target_m"] | 0.0f;

  PumpMode nextMode = PUMP_OFF;
  if (strcmp(modeStr, "TARGET") == 0) {
    nextMode = PUMP_TARGET;
  } else if (strcmp(modeStr, "MANUAL") == 0) {
    nextMode = PUMP_MANUAL;
  } else if (strcmp(modeStr, "OFF") == 0) {
    nextMode = PUMP_OFF;
  } else {
    nextMode = (rawPump == 1) ? PUMP_MANUAL : PUMP_OFF;
  }

  String cmdSig = String((int)nextMode) + ":" + String(newTargetLvl) + ":" + String(newTargetM, 2);

  if (cmdSig != lastCmdSig) {
    lastCmdSig = cmdSig;
    pumpMode = nextMode;
    targetLvl = newTargetLvl;
    targetFieldM = newTargetM;
    targetDone = false;
    pumpLockout = false;

    Serial.printf("Perintah pompa baru -> mode=%d target_lvl=%d target_m=%.2f\n",
                  (int)pumpMode, targetLvl, targetFieldM);
  }
}

// =====================================================
// 22. KIRIM TELEMETRI (HTTP atau MQTT: isi data dan balasan server sama)
// =====================================================

// Matikan pompa dan batalkan perintah. Perintah baru dari server tetap diterima setelah koneksi pulih.
void failSafePompa(const char* alasan) {
  if (pumpMode == PUMP_OFF) return;
  pumpMode = PUMP_OFF;
  lastCmdSig = "0:0:0.00";
  setPump(false);
  Serial.printf("Fail-safe: %s\n", alasan);
}

// Balasan server (HTTP: isi respons, MQTT: pesan di .../cmd): perintah pompa + kalibrasi
void terimaBalasan(JsonDocument& r) {
  lastServerRx = millis();
  parsePumpCommand(r);
  JsonObject c = r["cfg"];
  if (!c.isNull()) {
    applyServerCfg(c);
  }
  failCount = 0;
}

void bangunPayload(String& payload, bool denganKunci) {
  bool sensorGood = sensorOk && !sensorFault;

  // Ambil nilai yang dipotong untuk UI
  float safeLevel = level < 0.0f ? 0.0f : (level > TANK_CM ? TANK_CM : level);
  float tinggiNyataCm = safeLevel * cal.skala;
  float tinggiNyataM = tinggiNyataCm / 100.0f;

  JsonDocument d;
  d["id"] = DEVICE_ID;
  d["rssi"] = WiFi.RSSI();
  d["up"] = millis() / 1000UL;
  d["fw"] = FW_VERSION;
  d["pump"] = pumpRunning ? 1 : 0;
  d["pump_done"] = targetDone ? 1 : 0;
  if (pumpLockout) d["pump_lock"] = 1;   // pompa dihentikan pengaman alat (server mencatat alasannya)
  d["lvl"] = (int)status;
  d["status_txt"] = STATUS_TXT[status];
  d["tinggi_maket_cm"] = round(safeLevel * 10.0f) / 10.0f;
  d["tinggi_nyata_cm"] = round(tinggiNyataCm * 10.0f) / 10.0f;
  d["tinggi_nyata_m"] = round(tinggiNyataM * 100.0f) / 100.0f;
  d["rise"] = rateCm;

  d["base"] = cal.base;                 // server memeriksa kesamaan dasar agar tidak salah hitung
  if (cfgDitolak) d["cfg_rej"] = 1;
  if (calPush) { d["cal"] = 1; calPush = false; }

  if (sensorGood) {
    // dist = jarak NYATA yang setara dengan tinggi TERSARING (bukan bacaan mentah),
    // sehingga server tidak pernah menerima derau/lonjakan sensor.
    float distNyata = (thD0() - (level - cal.l0) / cal.k) * cal.skala;
    d["dist"] = round(distNyata * 10.0f) / 10.0f;
    d["dist_raw"] = round(distanceCm * cal.skala * 10.0f) / 10.0f;
  } else {
    d["err"] = 1;
  }
  // Info untuk kartu "Pengaturan tersimpan" di dashboard
  d["via"] = PAKAI_MQTT ? "mqtt" : "http";
  if (WiFi.status() == WL_CONNECTED) d["ssid"] = WiFi.SSID();
  d["wsrc"] = wifiPakaiSimpan ? "alat" : "konfigurasi.h";
#if PAKAI_MQTT
  d["mqh"] = MQTT_HOST;
#else
  d["mqh"] = serverUrl.length() ? serverUrl.c_str() : "mencari server";
#endif
  if (denganKunci) d["key"] = kunciAlat();   // MQTT: kunci alat ikut di isi pesan (HTTP: lewat header X-Device-Key)

  serializeJson(d, payload);
}

bool kirimHttpKe(const String& payload, const char* path, bool baca) {
  if (serverUrl.length() == 0) {
    // Jangan memblokir sekitar 1,5 detik saat pompa menyala; jeda 4 detik antar pencarian
    if (pumpRunning || (lastCari != 0 && millis() - lastCari < 4000UL)) {
      failCount++;
      return false;
    }
    lastCari = millis();
    Serial.println(F("Mencari server di Wi-Fi ini..."));
    if (!temukanServer()) {
      Serial.println(F("Server belum ditemukan. Pastikan JALANKAN.bat aktif, laptop satu Wi-Fi dengan alat, dan izin firewall sudah diberikan."));
      failCount++;
      return false;
    }
    Serial.printf("Server ditemukan: %s\n", serverUrl.c_str());
  }
  String url = serverUrl + path;
  bool https = serverUrl.startsWith("https");

  HTTPClient http;
  http.setTimeout(5000);

  bool begun = https ? http.begin(secureClient, url) : http.begin(plainClient, url);
  if (!begun) {
    failCount++;
    serverUrl = "";
    return false;
  }

  http.setFollowRedirects(HTTPC_FORCE_FOLLOW_REDIRECTS);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", kunciAlat());

  int code = http.POST(payload);
  bool ok = false;

  if (code == 200 && !baca) {
    ok = true;
  } else if (code == 200) {
    JsonDocument r;
    if (!deserializeJson(r, http.getString())) {
      terimaBalasan(r);
      ok = true;
    } else {
      failCount++;
    }
  } else {
    failCount++;
    Serial.printf("Kirim gagal, kode: %d\n", code);
  }

  http.end();
  if (ok) {
    httpGagal = 0;
  } else if (++httpGagal >= 3) {   // server tidak menjawab 3x: alamat mungkin berubah, cari ulang
    serverUrl = "";
    httpGagal = 0;
  }
  return ok;
}

bool kirimHttp(const String& payload) {
  return kirimHttpKe(payload, "/api/device/telemetry", true);
}

#if PAKAI_MQTT
// ---------------- MQTT ----------------
// Topik: <MQTT_PREFIX>/<DEVICE_ID>/telemetry (alat -> server), /cmd (server -> alat), /status ("online"/"offline")
PubSubClient mqtt;
String tTele, tCmd, tStatus;
unsigned long lastMqttTry = 0;
unsigned long lastCmdRx = 0;                       // kapan terakhir menerima perintah/balasan server
const unsigned long CMD_TIMEOUT_MS = 6000UL;       // pompa menyala tetapi 6 detik tanpa balasan server -> pompa dimatikan
const unsigned long MQTT_RETRY_MS = 5000UL;

void onMqtt(char* topic, byte* payload, unsigned int len) {
  static char rb[700];
  if (len == 0 || len >= sizeof(rb)) return;
  memcpy(rb, payload, len);
  rb[len] = 0;
  JsonDocument r;
  if (deserializeJson(r, (const char*)rb)) return;
  lastCmdRx = millis();
  terimaBalasan(r);
}

bool mqttSambung() {
  String cid = String("siaga-") + DEVICE_ID + "-" + String(ESP.getChipId());
  Serial.printf("MQTT: menyambung ke %s:%d ...\n", MQTT_HOST, (int)MQTT_PORT);
  // Pesan wasiat: bila alat mati mendadak, broker menerbitkan "offline" (retained) di topik status
  bool ok = mqtt.connect(cid.c_str(), MQTT_USER, MQTT_PASS, tStatus.c_str(), 1, true, "offline");
  if (!ok) {
    int st = mqtt.state();
    Serial.printf("MQTT gagal, kode %d (%s)\n", st,
                  st == 4 ? "user/sandi salah" : st == 5 ? "tidak diizinkan" : st == -2 ? "broker tidak terjangkau (host/port/TLS, atau Wi-Fi tanpa internet)" : "lihat TUTORIAL.md bagian 12");
    return false;
  }
  mqtt.subscribe(tCmd.c_str());
  mqtt.publish(tStatus.c_str(), "online", true);
  lastCmdRx = millis();
  Serial.printf("MQTT tersambung. Telemetri: %s | perintah: %s\n", tTele.c_str(), tCmd.c_str());
  return true;
}

// Dipanggil tiap putaran loop
void mqttJaga() {
  if (WiFi.status() != WL_CONNECTED) return;
  if (mqtt.connected()) {
    mqtt.loop();
    return;
  }
  // Putus: matikan pompa SEBELUM menyambung ulang (menyambung TLS bisa memblokir beberapa detik)
  failSafePompa("sambungan MQTT putus, pompa dimatikan");
  if (millis() - lastMqttTry >= MQTT_RETRY_MS) {
    lastMqttTry = millis();
    mqttSambung();
  }
}

bool kirimMqtt(const String& payload) {
  if (!mqtt.connected()) {
    failCount++;
    return false;
  }
  if (!mqtt.publish(tTele.c_str(), payload.c_str())) {
    failCount++;
    Serial.println(F("MQTT: publish gagal (paket lebih besar dari buffer?)"));
    return false;
  }
  return true;
}
#endif

// =====================================================
// 22b. KIRIM DATA SEKALI
// =====================================================

bool sendData() {
  if (WiFi.status() != WL_CONNECTED) {
    failCount++;
    return false;
  }

  String payload;
  bangunPayload(payload, PAKAI_MQTT);
#if PAKAI_MQTT
  bool ok = kirimMqtt(payload);    // balasan server datang belakangan lewat onMqtt()
#else
  bool ok = kirimHttp(payload);
#endif

  if (ok) {
    if (lastOkMs == 0 || millis() - lastOkMs > 30000UL) bipTersambung();
    lastOkMs = millis();
  }
  if (failCount >= 3) failSafePompa("koneksi ke server putus, pompa dimatikan");
  return ok;
}

// =====================================================
// 23. SETUP
// =====================================================

void setup() {
  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  pinMode(PIN_LED, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  buzzerTicker.attach_ms(100, polaBuzzer);
  tulisPompa(false);          // tulis level MATI dulu, baru jadikan OUTPUT (hindari relay klik saat boot)
  pinMode(PIN_PUMP, OUTPUT);

  digitalWrite(PIN_LED, LOW);
  digitalWrite(PIN_BUZZER, HIGH); // Tahan modul low-level agar mati saat boot
  tulisPompa(false);

  Serial.begin(115200);
  delay(200);

  analogWriteRange(1023);
  analogWriteFreq(1000);

  Serial.println("\nDESA KAWASPADA - V5.0 (JARINGAN LURUS)");

  loadCal();
  loadWifiSimpan();
  resetFilter(filt);
  Serial.printf("Tinwall %.1f x %.1f x %.1f cm | %.1f ml per cm | WASPADA %.0f ml, SIAGA %.0f ml, AWAS %.0f ml, penuh %.0f ml\n",
                TINWALL_P_CM, TINWALL_L_CM, TANK_CM, TINWALL_P_CM * TINWALL_L_CM,
                thW() * TINWALL_P_CM * TINWALL_L_CM, thS() * TINWALL_P_CM * TINWALL_L_CM,
                thA() * TINWALL_P_CM * TINWALL_L_CM, TANK_CM * TINWALL_P_CM * TINWALL_L_CM);
  Serial.printf("Jarak dasar %.2f cm. Kirim 'k' (tangki KOSONG) untuk kalibrasi dasar otomatis.\n", thD0());
  secureClient.setInsecure();
  secureClient.setBufferSizes(512, 512);
#if PAKAI_MQTT
  tTele = String(MQTT_PREFIX) + "/" + DEVICE_ID + "/telemetry";
  tCmd = String(MQTT_PREFIX) + "/" + DEVICE_ID + "/cmd";
  tStatus = String(MQTT_PREFIX) + "/" + DEVICE_ID + "/status";
  if (MQTT_TLS) mqtt.setClient(secureClient); else mqtt.setClient(plainClient);
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMqtt);
  mqtt.setBufferSize(768);
  mqtt.setKeepAlive(15);
  mqtt.setSocketTimeout(5);
  Serial.printf("Jalur data: MQTT %s:%d (%s), awalan topik \"%s\"\n", MQTT_HOST, (int)MQTT_PORT, MQTT_TLS ? "TLS" : "tanpa TLS", MQTT_PREFIX);
#else
  Serial.println(F("Jalur data: HTTP, server dicari otomatis di Wi-Fi yang sama"));
#endif
  if (connectWifi()) {
    bip(1);   // 1x = Wi-Fi tersambung
  } else {
    wifiPutusSejak = millis() ? millis() : 1;
    wifiMulaiMs = millis();
    portalMulai();   // Wi-Fi gagal / belum diisi: buka hotspot SIAGA-SETUP agar bisa diisi dari HP
  }
  Serial.println(F("Perintah Serial: k = kalibrasi dasar (tangki KOSONG), p = uji relay, w = buka portal setup Wi-Fi, x = hapus Wi-Fi tersimpan, R (huruf besar) = hapus SEMUA data alat"));
}

// =====================================================
// 24. LOOP
// =====================================================

void loop() {
  unsigned long ms = millis();
  portalJalan();   // layani halaman setup Wi-Fi bila terbuka

  // Perintah Serial: 'k' = kalibrasi dasar (tangki KOSONG)
  while (Serial.available()) {
    char ch = (char)Serial.read();
    if (ch == 'k' || ch == 'K') kalibrasiDasarSerial();
    if (ch == 'p' || ch == 'P') ujiRelaySerial();
    if (ch == 'w' || ch == 'W') portalMulai();
    if (ch == 'x') { hapusWifiSimpan(); Serial.println(F("Wi-Fi tersimpan dihapus. Restart alat.")); }
    if (ch == 'R') resetTotalAlat();   // huruf BESAR: hapus semua data alat
  }

  // -------------------------------------------------
  // PENGUKURAN SENSOR
  // -------------------------------------------------
  unsigned long measureInterval = pumpRunning ? 500UL : 1000UL;
  if (ms - lastMeasure >= measureInterval) {
    lastMeasure = ms;
    float d = readMedianCm();

    if (d < 0) {
      sensorOk = false;
      if (++sensorErrCount >= 5) {
        sensorFault = true;
      }
      Serial.println("Sensor: tidak ada pembacaan");
    } else {
      GeomMaket g = geom();
      Vonis v = jendela(g, d);

      if (v != V_OK) {
        // Bacaan mustahil (di luar jendela jarak): TIDAK dijadikan tinggi air.
        sensorOk = false;
        if (++sensorErrCount >= 5) {
          sensorFault = true;
        }
        Serial.printf("Sensor: jarak %.1f cm di luar jendela %s -> diabaikan\n", d,
                      v == V_JAUH ? "(lebih jauh dari dasar: cek kalibrasi dasar / sensor miring)"
                                  : "(terlalu dekat: bibir wadah/percikan/terhalang)");
      } else {
        sensorOk = true;
        sensorFault = false;
        sensorErrCount = 0;
        distanceCm = d;

        float lv = levelMentah(g, cal.k, cal.l0, d);   // 0..TANK_CM, tidak pernah minus
        Vonis f = langkah(filt, g, lv, EMA_ALPHA, MAX_TOLAK);
        if (f == V_LONJAKAN) {
          Serial.printf("Lonjakan %.2f cm diabaikan (tinggi tersaring tetap %.2f)\n", lv, filt.nilai);
        }
        level = filt.nilai;

        updateStatus(level);

        Serial.printf("Jarak %.1f cm | Maket %.2f cm | Lapangan %.2f m | %s | Pompa:%s\n",
                      d, level, level * cal.skala / 100.0f, STATUS_TXT[status],
                      pumpRunning ? "ON" : "OFF");
      }
    }
  }

  // -------------------------------------------------
  // RIWAYAT SENSOR 60 DETIK
  // -------------------------------------------------
  if (ms - lastHist >= 5000) {
    lastHist = ms;
    if (sensorOk) {
      if (histCount == 12) {
        rateCm = level - hist[histIdx];
      }
      hist[histIdx] = level;
      histIdx = (histIdx + 1) % 12;
      if (histCount < 12) histCount++;
    }
  }

  // -------------------------------------------------
  // ALARM DAN POMPA
  // -------------------------------------------------
#if PAKAI_MQTT
  mqttJaga();
  // Pompa sedang diperintah tetapi server tidak membalas (server/broker mati, Wi-Fi putus): matikan pompa
  if (pumpMode != PUMP_OFF && ms - lastCmdRx > CMD_TIMEOUT_MS) failSafePompa("tidak ada balasan dari server, pompa dimatikan");
#endif
  handleAlarm();
  handlePump();

  // -------------------------------------------------
  // PENGIRIMAN DATA
  // -------------------------------------------------
  // REALTIME (server lokal): kirim tiap 1 detik, selaras dengan pengukuran sensor 1 detik (dulu 3-5 detik)
  unsigned long sendInterval = 1000UL;
  if (sendNow || ms - lastSend >= sendInterval) {
    lastSend = ms;
    sendNow = false;
    sendData();
  }

  // -------------------------------------------------
  // WI-FI: pantau dan sambung ulang
  // -------------------------------------------------
  wifiJaga();
}