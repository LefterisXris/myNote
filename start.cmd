@echo off
rem MyNotes: ξεκινά τον τοπικό server και ανοίγει το παράθυρο της εφαρμογής.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Δεν βρέθηκε το Node.js. Εγκατάστησέ το και ξαναδοκίμασε.
  pause
  exit /b 1
)
start "MyNotes server" /min node server\index.js --open --auto-exit
