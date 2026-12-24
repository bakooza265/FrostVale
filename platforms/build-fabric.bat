@echo off
rem Builds the fabric jar into platforms\dist. Extra options are passed on, e.g.  build-fabric.bat --mc 26.3
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is needed to run the builder: https://nodejs.org & pause & exit /b 1)
node tools\build.mjs fabric %*
pause
