@echo off
title Build NovaVault plugin (lite, without the surprise features)
rem Builds the Paper plugin WITHOUT the surprise features (/daily reward and /tokens pay). Velocity/proxy support stays.
cd /d "%~dp0plugin"
where mvn >nul 2>nul || (echo Maven is not installed. Install Java 25 and Maven, then run this again. See SETUP.md, Part 4. & pause & exit /b 1)
call mvn -q clean package -Plite
if errorlevel 1 (echo. & echo BUILD FAILED. Copy the red error lines and send them to Realtotim. & pause & exit /b 1)
echo.
echo DONE. Your lite plugin file is in the "plugin\target" folder: NovaVault-6.41.0-lite.jar
echo Upload that file to your server's "plugins" folder (and remove any other NovaVault jar).
pause
