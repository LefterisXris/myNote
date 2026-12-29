@echo off
rem MyNotes launcher: starts the local server and opens the app window.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node 23.5 or newer and try again.
  pause
  exit /b 1
)
start "MyNotes server" /min node server\index.js --open --auto-exit
