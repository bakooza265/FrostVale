@echo off
rem Makes the zip you give to BUYERS: no license-server folder, no keys, no secrets, no build leftovers.
rem Run DO-NOT_SEND\license-server\setup.bat first so your public key is inside web\src\services\license-config.ts.
cd /d "%~dp0"
findstr /C:"LICENSE_PUBLIC_KEY = \"\"" web\src\services\license-config.ts >nul && (echo STOP: license-config.ts has no public key. Run DO-NOT_SEND\license-server\setup.bat first. & exit /b 1)
for %%I in ("%CD%") do set "FOLDER=%%~nxI"
cd ..
tar -a -c -f "%FOLDER%\NovaVault-release.zip" --exclude "DO-NOT_SEND" --exclude "license-server" --exclude "MAKE-LICENSE.*" --exclude "node_modules" --exclude ".next" --exclude ".env*" --exclude "data" --exclude "target" --exclude ".tools" --exclude "dist" --exclude "*.pem" --exclude "NovaVault-release*.zip" "%FOLDER%"
echo Made %FOLDER%\NovaVault-release.zip (without license-server)
pause
