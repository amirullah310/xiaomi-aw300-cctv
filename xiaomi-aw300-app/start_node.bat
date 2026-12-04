@echo off
REM ================================================================
REM  Mode NODE (peserta): ikut stream kamera dari laptop SUMBER
REM  dan jalankan model YOLO sendiri. Tidak perlu akun/go2rtc.
REM
REM  Pakai:  start_node.bat http://IP-SUMBER:8765  [NamaPerangkat]
REM  Contoh: start_node.bat http://10.113.19.149:8765 Laptop-A
REM  Tanpa argumen, akan ditanya alamat sumbernya.
REM ================================================================
cd /d "%~dp0"

set "SOURCE_URL=%~1"
set "NODE_NAME=%~2"

if "%SOURCE_URL%"=="" (
    set /p SOURCE_URL=Alamat laptop SUMBER (mis. http://10.113.19.149:8765):
)
if "%SOURCE_URL%"=="" (
    echo Alamat sumber kosong. Batal.
    pause
    exit /b 1
)
if "%NODE_NAME%"=="" set "NODE_NAME=%COMPUTERNAME%"

if not exist "dashboard\dist\index.html" (
    echo dashboard\dist belum ada. Jalankan dulu: cd dashboard ^&^& npm install ^&^& npm run build
    pause
    exit /b 1
)

REM port lokal node (boleh diubah kalau bentrok)
if "%DASHBOARD_PORT%"=="" set "DASHBOARD_PORT=8766"

echo Mode NODE -^> sumber %SOURCE_URL%  (nama: %NODE_NAME%)
start "" cmd /c "timeout /t 6 /nobreak >nul & start http://localhost:%DASHBOARD_PORT%"
echo Dashboard node: http://localhost:%DASHBOARD_PORT%  (tutup jendela ini untuk berhenti)
".venv\Scripts\python.exe" server.py
