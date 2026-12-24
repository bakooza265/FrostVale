@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Please install Node.js 20 or newer from https://nodejs.org first, then run this again. & pause & exit /b 1)
if not exist node_modules (echo Installing the preview helper... & call npm install)
node preview.mjs
pause
