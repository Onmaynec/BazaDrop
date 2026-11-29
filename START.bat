@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>&1 || goto node_error
node -e "const [a,b]=process.versions.node.split('.').map(Number);if(a<22||(a===22&&b<13))process.exit(1)" || goto node_error
where curl >nul 2>&1 || goto curl_error
node scripts/check-install.mjs
if errorlevel 1 (
 call npm ci --no-audit --no-fund || goto fail
 node scripts/check-install.mjs mark || goto fail
)
if not defined BAZA_DATA_DIR set "BAZA_DATA_DIR=.local"
if not exist "%BAZA_DATA_DIR%\catalog.json" (
 echo Первоначальная загрузка каталога может занять несколько минут.
 call npm run catalog:import || goto fail
)
call npm run catalog:verify || goto fail
call npm run build || goto fail
set "BAZA_OPEN_BROWSER=1"
if not defined BAZA_STEAM_AUTO set "BAZA_STEAM_AUTO=1"
call npm start
if errorlevel 1 goto fail
exit /b 0
:node_error
echo Требуется Node.js 22.13 или новее: https://nodejs.org
goto fail
:curl_error
echo Требуется curl.
goto fail
:fail
echo Ошибка запуска. Проверьте сообщения выше. Для диагностики: npm run doctor
pause
exit /b 1
