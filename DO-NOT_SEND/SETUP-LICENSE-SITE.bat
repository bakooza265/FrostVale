@echo off
title NovaVault license site setup
cd /d "%~dp0license-server"
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org ^(pick the LTS version^), then run this again. & pause & exit /b 1)
echo Installing the license site files (this can take a minute)...
call npm install || (echo npm install failed & pause & exit /b 1)
node tools\wizard.mjs
echo.
pause
