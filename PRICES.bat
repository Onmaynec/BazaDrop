@echo off
chcp 65001 >nul
cd /d "%~dp0"
if "%~1"=="" (
 call npm run catalog:prices -- --scope=cases
) else (
 call npm run catalog:prices -- %*
)
if errorlevel 1 goto fail
echo.
echo Импорт завершён. Если сервер запущен, выполните ADMIN.bat reload.
echo Для режима Steam: ADMIN.bat test-prices off
exit /b 0
:fail
echo Импорт остановлен. Сохранённые данные не удалены.
exit /b 1
