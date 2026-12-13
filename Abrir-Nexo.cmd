@echo off
setlocal
cd /d "%~dp0"
if exist "%~dp0runtime\node.exe" (
  set "NEXO_NODE=%~dp0runtime\node.exe"
) else (
  set "NEXO_NODE=node.exe"
  where node.exe >nul 2>&1
  if errorlevel 1 if exist "%ProgramFiles%\nodejs\node.exe" set "NEXO_NODE=%ProgramFiles%\nodejs\node.exe"
)
"%NEXO_NODE%" "%~dp0scripts\launch-nexo.js" %*
if errorlevel 1 pause
