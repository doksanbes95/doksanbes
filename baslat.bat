@echo off
chcp 65001 >nul
title DOKSANBES
cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
  echo [HATA] Python bulunamadI.
  echo        Python'u https://www.python.org adresinden kurup tekrar deneyin.
  pause
  exit /b 1
)

echo DOKSANBES yerel sunucusu baslatiliyor: http://localhost:8010
start "DOKSANBES - sunucu" /min cmd /c "python -m http.server 8010"
timeout /t 1 /nobreak >nul
start "" http://localhost:8010

echo.
echo  Calisiyor : http://localhost:8010
echo  Giris     : doksanbes / 414005
echo  Kapatmak  : asagidaki "DOKSANBES - sunucu" penceresini kapatin.
echo.
timeout /t 4 >nul
