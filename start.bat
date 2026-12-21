@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo First run: installing, one moment...
  call npm install
)
start "" "node_modules\electron\dist\electron.exe" .
