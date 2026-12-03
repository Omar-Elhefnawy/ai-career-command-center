@echo off
REM Double-click to run AI Career Command Center locally (no Docker needed).
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get the LTS version from https://nodejs.org and run this again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing dependencies - first run only, takes a few minutes...
  call npm install
  if errorlevel 1 ( echo npm install failed. & pause & exit /b 1 )
)
start "" cmd /c "timeout /t 25 >nul & start http://localhost:3000"
call npm run local
pause
