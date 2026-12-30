@echo off
setlocal
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 18+ is required. Download from https://nodejs.org/
  pause
  exit /b 1
)
set "SCRIPT_DIR=%~dp0"
set "PUB=%SCRIPT_DIR%.agents\skills\easygame\scripts\publish.mjs"
if not exist "%PUB%" set "PUB=%USERPROFILE%\.agents\skills\easygame\scripts\publish.mjs"
if not exist "%PUB%" set "PUB=%USERPROFILE%\.agents\skills\ai-minigame-publisher\scripts\publish.mjs"
if not exist "%PUB%" (
  echo [ERROR] Could not find easygame skill. Please run install.ps1 first.
  pause
  exit /b 1
)
set "WS=%SCRIPT_DIR%my-games"
if not exist "%WS%" mkdir "%WS%"
echo Starting AI Mini-Game Visual Studio...
node "%PUB%" studio --workspace "%WS%"
pause
