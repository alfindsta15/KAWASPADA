/*
  HAPUS DATA ALAT - membersihkan semua yang tersimpan di dalam alat, supaya bisa diuji dari nol.
  Dihapus: Wi-Fi tersimpan (portal SIAGA-SETUP), kalibrasi dasar/ambang, dan sisa konfigurasi Wi-Fi di chip.
  Cara pakai: upload sketsa ini, buka Serial Monitor 115200, tunggu "SELESAI". Lalu upload firmware utama desa_kawaspada.
  Saran: lepas selang/pompa dari alat selama langkah ini. Sketsa ini tidak mengaktifkan pompa.
  (Alternatif tanpa sketsa ini: saat upload firmware utama pilih Tools > Erase Flash > "All Flash Contents".)
*/
#include <ESP8266WiFi.h>
#include <EEPROM.h>

const int LED_NODEMCU = 2;   // LED bawaan NodeMCU (aktif LOW)

void setup() {
  Serial.begin(115200);
  pinMode(LED_NODEMCU, OUTPUT);
  digitalWrite(LED_NODEMCU, HIGH);
  delay(800);
  Serial.println("\n=== HAPUS DATA ALAT ===");

  EEPROM.begin(512);
  for (int i = 0; i < 512; i++) EEPROM.write(i, 0xFF);
  EEPROM.commit();
  int sisa = 0;
  for (int i = 0; i < 512; i++) if (EEPROM.read(i) != 0xFF) sisa++;
  Serial.printf("Memori alat (kalibrasi + Wi-Fi tersimpan): %s\n", sisa == 0 ? "BERSIH" : "GAGAL dibersihkan");

  WiFi.persistent(true);
  WiFi.disconnect(true);
  WiFi.mode(WIFI_OFF);
  bool cfg = ESP.eraseConfig();
  Serial.printf("Konfigurasi Wi-Fi di chip: %s\n", cfg ? "BERSIH" : "GAGAL dibersihkan");

  if (sisa == 0 && cfg) Serial.println("SELESAI. Sekarang upload firmware utama desa_kawaspada (LED berkedip pelan = sudah bersih).");
  else Serial.println("Ada yang gagal. Ulangi, atau pakai Tools > Erase Flash > All Flash Contents saat upload.");
}

void loop() {
  digitalWrite(LED_NODEMCU, LOW);  delay(1000);
  digitalWrite(LED_NODEMCU, HIGH); delay(1000);
}
