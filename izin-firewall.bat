@echo off
rem Membuka izin firewall Windows agar alat (ESP8266) bisa menjangkau server. Dijalankan otomatis oleh JALANKAN.bat (hanya sekali).
netsh advfirewall firewall delete rule name="KAWASPADA" >nul 2>&1
netsh advfirewall firewall add rule name="KAWASPADA" dir=in action=allow protocol=TCP localport=3002 profile=private,domain >nul
netsh advfirewall firewall add rule name="KAWASPADA" dir=in action=allow protocol=UDP localport=3003 profile=private,domain >nul
echo Izin firewall dipasang (TCP 3002 dan UDP 3003, jaringan Pribadi). Jendela ini boleh ditutup.
timeout /t 3 >nul
