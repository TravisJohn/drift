@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\.bin\vite.cmd" (
    echo Installing DRIFT dependencies...
    call npm.cmd ci || goto failed
)
echo Keep this window open while exploring the Warm Retro bridge.
echo Press Esc in the game to compare Classic and Warm Retro.
call npm.cmd run dev:retro
if errorlevel 1 goto failed
exit /b 0

:failed
echo DRIFT could not start. Check the error above.
pause
exit /b 1
