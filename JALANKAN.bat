@echo off
setlocal EnableExtensions
chcp 65001 >nul
title KAWASPADA - Server

rem =====================================================
rem KAWASPADA - STARTUP SERVER
rem Mendukung folder dengan spasi dan karakter khusus &
rem =====================================================

cd /d "%~dp0"
if errorlevel 1 (
    echo GAGAL: Tidak dapat membuka folder proyek.
    pause
    exit /b 1
)

set "PORT=3002"

rem =====================================================
rem 1. PERIKSA NODE.JS
rem Minimal Node.js versi 20
rem =====================================================

echo.
echo ==========================================
echo         KAWASPADA - SERVER
echo ==========================================
echo.

where node >nul 2>&1

if errorlevel 1 (
    echo Node.js belum terpasang.
    echo Membuka halaman unduhan Node.js...
    start "" "https://nodejs.org/en/download"
    pause
    exit /b 1
)

node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)"

if errorlevel 1 (
    echo Node.js membutuhkan versi 20 atau lebih baru.
    node --version
    start "" "https://nodejs.org/en/download"
    pause
    exit /b 1
)

echo [OK] Node.js tersedia.
node --version

rem =====================================================
rem 2. PERIKSA DAN PASANG DEPENDENSI
rem =====================================================

if not exist "node_modules\baileys-voip\package.json" (

    echo.
    echo Memasang paket yang dibutuhkan...
    echo Proses ini membutuhkan koneksi internet.
    echo.

    call npm install --no-audit --no-fund

    if errorlevel 1 (
        echo.
        echo ==========================================
        echo GAGAL MEMASANG DEPENDENSI
        echo ==========================================
        echo Periksa koneksi internet dan konfigurasi npm.
        pause
        exit /b 1
    )
)

echo.
echo [OK] Pemeriksaan dependensi selesai.

rem =====================================================
rem 3. PERIKSA FILE SERVER
rem =====================================================

if not exist "server\server.js" (
    echo.
    echo ERROR: File server\server.js tidak ditemukan.
    pause
    exit /b 1
)

if not exist "izin-firewall.bat" (
    echo.
    echo PERINGATAN: izin-firewall.bat tidak ditemukan.
    echo Pemeriksaan izin firewall dilewati.
    goto firewall_selesai
)

rem =====================================================
rem 4. KONFIGURASI FIREWALL
rem =====================================================

netsh advfirewall firewall show rule name="KAWASPADA" >nul 2>&1

if errorlevel 1 (
    echo.
    echo Meminta izin firewall...
    echo Klik YES jika muncul permintaan administrator.

    powershell -NoProfile -Command "Start-Process -FilePath '%~dp0izin-firewall.bat' -Verb RunAs -Wait"
)

:firewall_selesai

echo.
echo [OK] Pemeriksaan firewall selesai.

rem =====================================================
rem 5. KONFIGURASI MQTT (OPSIONAL)
rem =====================================================

rem Hapus REM jika ingin menggunakan MQTT eksternal.

rem set "MQTT_URL=mqtts://alamat-broker-anda:8883"
rem set "MQTT_USER=isi_user_server"
rem set "MQTT_PASS=isi_sandi_server"

rem =====================================================
rem 6. BUKA DASHBOARD OTOMATIS
rem =====================================================

echo.
echo Membuka dashboard KAWASPADA...
echo Alamat: http://localhost:%PORT%

start "" /min cmd /c "timeout /t 4 /nobreak >nul & start "" "http://localhost:%PORT%""

rem =====================================================
rem 7. JALANKAN SERVER
rem =====================================================

:ulang

echo.
echo ==========================================
echo MENJALANKAN SERVER KAWASPADA
echo ==========================================
echo.

node server\server.js

set "SERVER_EXIT=%ERRORLEVEL%"

if "%SERVER_EXIT%"=="2" (
    echo.
    echo ==========================================
    echo PORT %PORT% BERMASALAH
    echo ==========================================
    echo Port kemungkinan digunakan program lain.
    echo Periksa server atau tutup instance lainnya.
    pause
    exit /b 2
)

echo.
echo Server berhenti dengan kode: %SERVER_EXIT%
echo Server akan dimulai ulang dalam 5 detik.
echo Tekan CTRL+C untuk menghentikan proses.

timeout /t 5 /nobreak >nul

goto ulang