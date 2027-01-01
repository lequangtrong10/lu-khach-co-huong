@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

if not exist "dist\index.html" (
  echo [LOI] Khong tim thay dist\index.html. Hay chay "npm run build" truoc.
  pause
  exit /b 1
)

where node >nul 2>&1
if %errorlevel%==0 (
  node scripts\serve-offline.mjs
  goto :end
)

where python >nul 2>&1
if %errorlevel%==0 (
  echo =====================================================
  echo   Lu Khach Co Huong — Offline Local Server (Python)
  echo   Mo trinh duyet tai: http://127.0.0.1:4173/
  echo   Dong cua so nay hoac nhan Ctrl+C de tat tro choi.
  echo =====================================================
  start "" http://127.0.0.1:4173/
  python -m http.server 4173 --bind 127.0.0.1 --directory dist
  goto :end
)

echo [LOI] Khong tim thay Node.js hoac Python de chay may chu offline.
pause

:end
endlocal
