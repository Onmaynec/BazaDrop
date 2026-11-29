@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>&1 || (echo Установите Node.js 22 LTS или новее с https://nodejs.org & pause & exit /b 1)
node -e "const [a,b]=process.versions.node.split('.').map(Number);if(a<22||(a===22&&b<13))process.exit(1)" || (echo Требуется Node.js 22.13+ & pause & exit /b 1)
where curl >nul 2>&1 || (echo Требуется curl & pause & exit /b 1)
call npm ci --no-audit --no-fund || goto fail
if not exist ".local\catalog.json" (
 echo Первоначальная загрузка каталога может занять несколько минут.
 call npm run catalog:import || goto fail
)
call npm run build || goto fail
set "BAZA_OPEN_BROWSER=1"
call npm start
if errorlevel 1 goto fail
exit /b 0
:fail
echo Ошибка запуска. Проверьте сообщения выше.
pause
exit /b 1
