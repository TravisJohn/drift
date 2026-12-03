@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\.bin\vite.cmd" (
    echo Installing DRIFT dependencies...
    call npm.cmd ci || goto failed
)
echo Keep this window open while exploring the learning lab.
echo Select Begin or Continue to open the holographic station.
call npm.cmd run dev:learning
if errorlevel 1 goto failed
exit /b 0

:failed
echo DRIFT could not start. Check the error above.
pause
exit /b 1
