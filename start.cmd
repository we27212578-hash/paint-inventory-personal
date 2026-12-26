@echo off
chcp 65001 >nul
title Paint Inventory
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Opening the download page...
  start "" https://nodejs.org/en/download
  pause
  exit /b 1
)
node server\server.mjs --open
if errorlevel 1 pause
