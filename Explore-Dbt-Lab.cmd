@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\.bin\vite.cmd" (
    call npm.cmd ci || goto failed
)
echo Choose Explore freely or Continue voyage to open the dbt practice.
call npm.cmd run dev -- --host 127.0.0.1 --port 5197 --strictPort --open "/?dbt"
if errorlevel 1 goto failed
exit /b 0
:failed
echo The dbt lab could not start. Check the message above.
pause
exit /b 1
