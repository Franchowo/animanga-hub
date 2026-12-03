@echo off
title AniManga Hub Editor
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
  echo Python is not installed or not in PATH.
  echo Install it from https://www.python.org/downloads/ and try again.
  pause
  exit /b 1
)
python tools\editor_server.py
if errorlevel 1 pause
