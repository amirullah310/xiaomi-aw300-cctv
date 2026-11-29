@echo off
REM Jalankan go2rtc (kalau belum berjalan) + server dashboard, lalu buka browser.
cd /d "%~dp0"

tasklist /FI "IMAGENAME eq go2rtc.exe" | find /I "go2rtc.exe" >nul
if errorlevel 1 (
    echo Menjalankan go2rtc...
    start "go2rtc" /min go2rtc.exe
    timeout /t 3 /nobreak >nul
) else (
    echo go2rtc sudah berjalan.
)

if not exist "dashboard\dist\index.html" (
    echo dashboard\dist belum ada. Jalankan dulu: cd dashboard ^&^& npm install ^&^& npm run build
    pause
    exit /b 1
)

start "" cmd /c "timeout /t 8 /nobreak >nul & start http://localhost:8765"
echo Dashboard: http://localhost:8765  (tutup jendela ini untuk berhenti)
".venv\Scripts\python.exe" server.py
