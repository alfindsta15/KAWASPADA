@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   HAPUS SEMUA DATA TERSIMPAN - KAWASPADA
echo ============================================================
echo Yang dihapus: riwayat bacaan, catatan kejadian, semua pengaturan,
echo kata sandi admin, token WhatsApp/AI/Telegram, sesi WhatsApp, kunci enkripsi.
echo Alat akan dipasangkan ulang otomatis saat server dinyalakan lagi.
echo.
echo PENTING: tutup dulu jendela JALANKAN.bat (server harus berhenti).
echo.
set /p Y=Ketik HAPUS lalu tekan Enter untuk melanjutkan: 
if /i not "%Y%"=="HAPUS" (
  echo Dibatalkan. Tidak ada yang dihapus.
  pause
  exit /b
)
del /f /q "server\data.json" "server\data.json.tmp" "server\secret.key" "server\.tulis-uji" 2>nul
if exist "server\wa-session" rmdir /s /q "server\wa-session"
echo.
echo Selesai. Data sudah bersih.
echo Jalankan JALANKAN.bat: kata sandi admin BARU tampil di jendela hitam (catat, hanya tampil sekali).
echo Wi-Fi tersimpan di ALAT dihapus dengan: Serial Monitor kirim huruf x, atau upload dengan Erase Flash "All Flash Contents".
pause
