@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\.bin\vite.cmd" (
    echo Installing DRIFT dependencies...
    call npm.cmd ci || goto failed
)
echo Keep this window open while using the traveller logbook.
echo Select Begin or Continue to open the personal archive.
call npm.cmd run dev:logbook
if errorlevel 1 goto failed
exit /b 0
:failed
echo DRIFT could not start. Check the error above.
pause
exit /b 1
