@echo off
rem Compiles and runs the dependency-free core tests. Needs JDK 21+ on PATH.
setlocal
cd /d "%~dp0"
set OUT=%TEMP%\novavault-core-tests
if exist "%OUT%" rmdir /s /q "%OUT%"
mkdir "%OUT%"
dir /s /b src\main\java\com\novavault\core\*.java src\main\java\com\novavault\extras\*.java src\test\java\*.java > "%OUT%\sources.txt"
javac --release 21 -encoding UTF-8 -d "%OUT%" @"%OUT%\sources.txt" || exit /b 1
java -cp "%OUT%" com.novavault.core.TestRunner
