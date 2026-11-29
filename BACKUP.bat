@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Остановите BAZA DROP перед созданием резервной копии.
call npm run backup -- %*
