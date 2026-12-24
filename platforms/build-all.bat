@echo off
cd /d "%~dp0"
set OK=
set BAD=
for %%P in (velocity bungee sponge fabric neoforge forge) do (
  node tools\build.mjs %%P %* && (set OK=%OK% %%P) || (set BAD=%BAD% %%P)
)
echo.
echo Built: %OK%
echo Failed: %BAD%
pause
