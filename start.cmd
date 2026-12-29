@echo off
rem MyNotes launcher: starts the local server hidden (no second window) and opens the app window.
rem The server stops by itself about half a minute after the app window is closed. Its log is mynotes.log.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node 23.5 or newer and try again.
  pause
  exit /b 1
)
powershell -NoProfile -WindowStyle Hidden -Command "Start-Process node -ArgumentList 'server/index.js','--open','--auto-exit','--log' -WindowStyle Hidden" >nul 2>nul
if errorlevel 1 start "MyNotes server" /min node server\index.js --open --auto-exit
