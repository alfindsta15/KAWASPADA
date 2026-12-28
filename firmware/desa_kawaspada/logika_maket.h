#ifndef LOGIKA_MAKET_H
#define LOGIKA_MAKET_H

#include <Arduino.h>
#include <math.h>

// =====================================================
// 1. STRUKTUR GEOMETRI MAKET
// =====================================================

struct GeomMaket {
  float d0;
  float tinggi;
  float margin;
  float minJarak;
  float zeroBand;
  float maxLonjakan;
};

// =====================================================
// 2. STATUS PEMBACAAN SENSOR
// =====================================================

enum Vonis {
  V_OK,
  V_JAUH,
  V_DEKAT,
  V_LONJAKAN
};

// =====================================================
// 3. STRUKTUR FILTER
// =====================================================

struct FilterLevel {
  float nilai;
  bool siap;
  int lonjakanBeruntun;
};

// =====================================================
// 4. VALIDASI KALIBRASI
// =====================================================

inline bool kalibrasiMasukAkal(
  float base,
  float skala,
  float awas,
  float tinggi,
  float minJarak,
  float d0Maks
) {
  if (!isfinite(base) || !isfinite(skala) ||
      !isfinite(awas) || !isfinite(tinggi)) {
    return false;
  }

  if (base <= 0.0f || skala <= 0.0f ||
      tinggi <= 0.0f || awas <= 0.0f) {
    return false;
  }

  float d0 = base / skala;
  float batasAwas = awas / skala;

  if (d0 < tinggi + minJarak) return false;
  if (d0 > d0Maks) return false;
  if (batasAwas > tinggi) return false;

  return true;
}

// =====================================================
// 5. RESET FILTER
// =====================================================

inline void resetFilter(FilterLevel &f) {
  f.nilai = 0.0f;
  f.siap = false;
  f.lonjakanBeruntun = 0;
}

// =====================================================
// 6. PEMERIKSAAN JENDELA JARAK SENSOR
// =====================================================

inline Vonis jendela(const GeomMaket &g, float jarak) {
  if (!isfinite(jarak) || !isfinite(g.d0)) {
    return V_DEKAT;
  }

  float batasJauh = g.d0 + g.margin;
  float batasDekat = g.d0 - g.tinggi - g.margin;

  if (batasDekat < g.minJarak) {
    batasDekat = g.minJarak;
  }

  if (jarak > batasJauh) {
    return V_JAUH;
  }

  if (jarak < batasDekat) {
    return V_DEKAT;
  }

  return V_OK;
}

// =====================================================
// 7. KONVERSI JARAK MENJADI TINGGI AIR MAKET
// =====================================================

inline float levelMentah(
  const GeomMaket &g,
  float k,
  float l0,
  float jarak
) {
  if (!isfinite(jarak) || !isfinite(k) || !isfinite(l0)) {
    return 0.0f;
  }

  // Selisih jarak sensor terhadap dasar wadah.
  float hasil = ((g.d0 - jarak) * k) + l0;

  // Tinggi air tidak boleh negatif.
  if (hasil < 0.0f) {
    hasil = 0.0f;
  }

  // Tinggi air tidak boleh melebihi kapasitas wadah.
  if (hasil > g.tinggi) {
    hasil = g.tinggi;
  }

  // Menghilangkan derau ketika wadah kosong.
  if (hasil <= g.zeroBand) {
    hasil = 0.0f;
  }

  return hasil;
}

// =====================================================
// 8. FILTER LONJAKAN DAN EXPONENTIAL MOVING AVERAGE
// =====================================================

inline Vonis langkah(
  FilterLevel &f,
  const GeomMaket &g,
  float nilaiBaru,
  float alpha,
  int maxTolak
) {
  if (!isfinite(nilaiBaru)) {
    return V_LONJAKAN;
  }

  // Batasi nilai agar tetap dalam kapasitas wadah.
  if (nilaiBaru < 0.0f) nilaiBaru = 0.0f;
  if (nilaiBaru > g.tinggi) nilaiBaru = g.tinggi;

  // Pembacaan pertama menjadi nilai awal filter.
  if (!f.siap) {
    f.nilai = nilaiBaru;
    f.siap = true;
    f.lonjakanBeruntun = 0;
    return V_OK;
  }

  // Deteksi perubahan tinggi yang terlalu besar.
  float selisih = fabsf(nilaiBaru - f.nilai);

  if (selisih > g.maxLonjakan) {
    f.lonjakanBeruntun++;

    // Tolak lonjakan sementara.
    if (f.lonjakanBeruntun <= maxTolak) {
      return V_LONJAKAN;
    }
  }

  // Pembacaan kembali normal.
  f.lonjakanBeruntun = 0;

  // Pengaman nilai alpha.
  if (alpha < 0.0f) alpha = 0.0f;
  if (alpha > 1.0f) alpha = 1.0f;

  // Exponential Moving Average (EMA).
  f.nilai = (alpha * nilaiBaru) +
            ((1.0f - alpha) * f.nilai);

  // Pastikan hasil tetap dalam rentang wadah.
  if (f.nilai < 0.0f) f.nilai = 0.0f;
  if (f.nilai > g.tinggi) f.nilai = g.tinggi;

  return V_OK;
}

#endif
