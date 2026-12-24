@echo off
rem SELLER ONLY (never give this file to buyers; make-release leaves it out).
rem Makes a license key. Double-click and answer the questions, or:  MAKE-LICENSE.bat "Cool Server" 30 2
rem   (name, days until it expires - 0 or empty = never, number of websites)
rem Uses license-server\.env (ADMIN_TOKEN). For the hosted site set first:  set LICENSE_URL=https://your-license-site.vercel.app
cd /d "%~dp0"
if not exist license-server\.env (echo license-server\.env not found. Run SETUP-LICENSE-SITE.bat first. & pause & exit /b 1)
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org & pause & exit /b 1)
if not "%~1"=="" goto run
set /p NAME=Buyer name: 
set /p DAYS=Days until it expires (empty = never): 
set /p SITES=How many websites [1]: 
if "%SITES%"=="" set SITES=1
if "%DAYS%"=="0" set DAYS=
if "%DAYS%"=="" (call license-server\make-license.bat "%NAME%" "" %SITES%) else (call license-server\make-license.bat "%NAME%" %DAYS% %SITES%)
pause
exit /b
:run
call license-server\make-license.bat %*
