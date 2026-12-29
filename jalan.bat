@echo off
setlocal EnableExtensions
title SuperAI Studio
cd /d "%~dp0"

set "NODE_DIR="
where node >nul 2>&1
if not errorlevel 1 goto nodeSiap

if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_DIR=%ProgramFiles%\nodejs"
if not defined NODE_DIR if exist "%ProgramFiles(x86)%\nodejs\node.exe" set "NODE_DIR=%ProgramFiles(x86)%nodejs"
if not defined NODE_DIR if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_DIR=%LOCALAPPDATA%\Programs\nodejs"
if not defined NODE_DIR for /d %%D in ("%USERPROFILE%\.qoder\tools\node*") do if exist "%%~D\node.exe" set "NODE_DIR=%%~D"

:nodeSiap
if defined NODE_DIR set "PATH=%NODE_DIR%;%PATH%"
where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo Node.js belum ditemukan.
  echo Instal Node.js LTS dari https://nodejs.org lalu buka lagi jalan.bat.
  echo.
  pause
  exit /b 1
)

node "%~dp0scripts\launch.mjs" %*
set "HASIL=%ERRORLEVEL%"
if not "%HASIL%"=="0" pause
exit /b %HASIL%
