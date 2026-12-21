@echo off
cd /d "%~dp0"
call npm install
call npm run dist
echo.
echo Done. The app is in the dist\win-unpacked folder: Lodestar.exe
pause
