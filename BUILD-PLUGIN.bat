@echo off
title Build NovaVault plugin
cd /d "%~dp0plugin"
where mvn >nul 2>nul || (echo Maven is not installed. Install Java 25 and Maven, then run this again. See SETUP.md, Part 4. & pause & exit /b 1)
call mvn -q clean package
if errorlevel 1 (echo. & echo BUILD FAILED. Copy the red error lines and send them to Realtotim. & pause & exit /b 1)
echo.
echo DONE. Your plugin file is in the "plugin\target" folder: NovaVault-6.41.0.jar
echo Upload that file to your server's "plugins" folder.
pause
