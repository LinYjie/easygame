@echo off
setlocal
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 18+ is required. Download from https://nodejs.org/
  pause
  exit /b 1
)
set "WS=%USERPROFILE%\ai-minigame-workspace"
if not exist "%WS%" mkdir "%WS%"
echo Starting AI Mini-Game Visual Studio...
node "%~dp0publish.mjs" studio --workspace "%WS%"
pause
