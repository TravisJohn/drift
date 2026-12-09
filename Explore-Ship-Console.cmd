@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\.bin\vite.cmd" (
    call npm.cmd ci || goto failed
)
echo Choose Explore freely or Continue voyage to open the Ship console.
call npm.cmd run dev -- --host 127.0.0.1 --open "/?deck=ship"
if errorlevel 1 goto failed
exit /b 0

:failed
echo DRIFT could not start. Check the error above.
pause
exit /b 1
