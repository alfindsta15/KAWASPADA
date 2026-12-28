/*
  UJI KONEKSI - hanya menguji Wi-Fi dan server (tanpa sensor/pompa). Pakai konfigurasi.h yang sama.
  Upload, buka Serial Monitor 115200. Hasil tiap 10 detik:
    LED NodeMCU menyala terus = Wi-Fi OK dan server ditemukan | berkedip cepat = Wi-Fi gagal | berkedip lambat = Wi-Fi OK, server tidak ketemu
  Sketsa ini TIDAK perlu diubah. Bila ini berhasil, firmware utama pasti bisa terhubung.
*/
#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiUdp.h>
#include <EEPROM.h>
#include "konfigurasi.h"

const int LED_NODEMCU = 2;   // LED bawaan NodeMCU (aktif LOW)
// Wi-Fi yang tersimpan di alat oleh firmware utama (portal SIAGA-SETUP). Harus sama dengan firmware utama.
struct WifiSimpan { uint32_t magic; char ssid[33]; char pass[65]; };
WifiSimpan wsave;
const char* kSS[2]; const char* kPP[2]; int kN = 0; int kIdx = 0;
void bangunKandidat() {
  EEPROM.begin(512);
  EEPROM.get(64, wsave);
  bool simpan = wsave.magic == 0x57494631UL && wsave.ssid[0];
  wsave.ssid[32] = 0; wsave.pass[64] = 0;
  kN = 0;
  if (simpan) { kSS[kN] = wsave.ssid; kPP[kN] = wsave.pass; kN++; }
  bool kosong = !WIFI_SSID[0] || strcmp(WIFI_SSID, "NAMA_WIFI") == 0;
  if (!kosong && !(simpan && strcmp(WIFI_SSID, wsave.ssid) == 0 && strcmp(WIFI_PASS, wsave.pass) == 0)) { kSS[kN] = WIFI_SSID; kPP[kN] = WIFI_PASS; kN++; }
}
#ifndef SERVER_URL
#define SERVER_URL ""
#endif

String cariServer() {
  if (SERVER_URL[0]) return String(SERVER_URL);
  WiFiUDP udp;
  udp.begin(0);
  IPAddress bc((uint32_t)WiFi.localIP() | ~(uint32_t)WiFi.subnetMask());
  unsigned long t0 = millis();
  int kirim = 0;
  unsigned long tk = 0;
  while (millis() - t0 < 3000UL) {
    if (kirim < 3 && (kirim == 0 || millis() - tk > 800UL)) {
      udp.beginPacket(bc, 3003); udp.write((const uint8_t*)"SIAGA?", 6); udp.endPacket();
      udp.beginPacket(IPAddress(255, 255, 255, 255), 3003); udp.write((const uint8_t*)"SIAGA?", 6); udp.endPacket();
      tk = millis(); kirim++;
    }
    int n = udp.parsePacket();
    if (n > 0) {
      char b[48]; int l = udp.read(b, 47); b[l > 0 ? l : 0] = 0;
      if (strncmp(b, "SIAGA|", 6) == 0) { udp.stop(); return String("http://") + udp.remoteIP().toString() + ":" + String(atoi(b + 6)); }
    }
    delay(10);
  }
  udp.stop();
  IPAddress gw = WiFi.gatewayIP();
  WiFiClient c; c.setTimeout(1500);
  if (gw != IPAddress(0, 0, 0, 0) && c.connect(gw, 3002)) { c.stop(); return String("http://") + gw.toString() + ":3002"; }
  return "";
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_NODEMCU, OUTPUT);
  digitalWrite(LED_NODEMCU, HIGH);
  delay(500);
  Serial.println("\n=== UJI KONEKSI KAWASPADA ===");
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setSleepMode(WIFI_NONE_SLEEP);
  bangunKandidat();
  Serial.printf("Pindai Wi-Fi...\n");
  int n = WiFi.scanNetworks();
  bool ada = false;
  for (int k = 0; k < n; k++) {
    bool sama = kN > 0 && WiFi.SSID(k) == String(kSS[0]);
    if (sama) ada = true;
    Serial.printf("  %s%-24s %4d dBm  kanal %2d\n", sama ? "> " : "  ", WiFi.SSID(k).c_str(), (int)WiFi.RSSI(k), (int)WiFi.channel(k));
  }
  if (kN == 0) Serial.println("Belum ada Wi-Fi: isi WIFI_SSID di konfigurasi.h, ATAU upload firmware utama lalu isi lewat hotspot SIAGA-SETUP.");
  else {
    Serial.printf("Wi-Fi yang diuji: \"%s\"%s\n", kSS[0], kN > 1 ? " lalu cadangan dari konfigurasi.h" : "");
    Serial.println(ada ? "OK: Wi-Fi tersebut terlihat (tanda >)." : "MASALAH: Wi-Fi tersebut TIDAK terlihat. Cek nama, jarak, dan pastikan 2,4 GHz (bukan 5 GHz).");
  }
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    if (kN == 0) { Serial.println("Tidak ada Wi-Fi untuk diuji (lihat pesan di atas)."); delay(5000); return; }
    kIdx = (kIdx + 1) % kN;
    Serial.printf("Menyambung ke \"%s\" ...\n", kSS[kIdx]);
    WiFi.disconnect();
    delay(200);
    WiFi.begin(kSS[kIdx], kPP[kIdx]);
    unsigned long t = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - t < 20000UL) {
      digitalWrite(LED_NODEMCU, !digitalRead(LED_NODEMCU));
      delay(150);
      Serial.print(".");
    }
    Serial.println();
    if (WiFi.status() != WL_CONNECTED) {
      int st = WiFi.status();
      Serial.printf("GAGAL, kode %d: %s\n", st,
        st == WL_NO_SSID_AVAIL ? "Wi-Fi tidak terlihat (nama salah / 5 GHz / terlalu jauh)" :
        st == WL_CONNECT_FAILED || st == WL_WRONG_PASSWORD ? "SANDI SALAH atau ditolak router (WPA3-saja tidak didukung)" :
        "tidak ada jawaban dari router (sinyal lemah / router sibuk)");
      return;
    }
    Serial.printf("WI-FI OK: IP %s | gateway %s | sinyal %d dBm\n", WiFi.localIP().toString().c_str(), WiFi.gatewayIP().toString().c_str(), (int)WiFi.RSSI());
  }
  Serial.println("Mencari server dashboard...");
  String url = cariServer();
  if (url == "") {
    Serial.println("SERVER TIDAK KETEMU. Cek: (1) JALANKAN.bat aktif, (2) laptop di Wi-Fi yang SAMA, (3) klik Yes pada izin firewall,");
    Serial.println("  (4) 'AP isolation' router mati. Cadangan: isi SERVER_URL di konfigurasi.h, mis. #define SERVER_URL \"http://192.168.1.5:3002\"");
    for (int i = 0; i < 20; i++) { digitalWrite(LED_NODEMCU, !digitalRead(LED_NODEMCU)); delay(500); }
    return;
  }
  Serial.printf("Server: %s\n", url.c_str());
  WiFiClient cl;
  HTTPClient http;
  http.setTimeout(4000);
  if (http.begin(cl, url + "/login")) {
    int code = http.GET();
    Serial.printf("Uji buka dashboard: kode %d %s\n", code, code == 200 ? "= BERHASIL, alat bisa menjangkau server" : "(seharusnya 200)");
    http.end();
    if (code == 200) {
      Serial.println("*** SEMUA OK. Upload firmware utama desa_kawaspada. ***");
      digitalWrite(LED_NODEMCU, LOW);
      delay(10000);
      return;
    }
  }
  delay(5000);
}
