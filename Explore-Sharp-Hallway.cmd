@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\.bin\vite.cmd" (
    call npm.cmd ci || goto failed
)
echo Choose Begin first watch to enter the forward hallway at 1x render scale.
call npm.cmd run dev -- --host 127.0.0.1 --open "/?hallway=sharp"
if errorlevel 1 goto failed
exit /b 0

:failed
echo DRIFT could not start. Check the error above.
pause
exit /b 1
