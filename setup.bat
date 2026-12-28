@echo off
rem One-time setup on Windows. Needs Python 3.11 or 3.12 and Node.js 20.19+.
cd /d "%~dp0backend" || exit /b 1
where py >nul 2>nul && (py -3.12 -m venv .venv || py -3.11 -m venv .venv || py -3 -m venv .venv) || python -m venv .venv
if not exist .venv\Scripts\python.exe (echo Python 3.11+ was not found. & pause & exit /b 1)
.venv\Scripts\python -m pip install --upgrade pip
.venv\Scripts\python -m pip install -r requirements.txt || (echo Backend install failed. & pause & exit /b 1)
.venv\Scripts\python scripts\download_model.py
cd /d "%~dp0frontend"
call npm ci || (echo Frontend install failed. Is Node.js installed? & pause & exit /b 1)
echo.
echo Setup complete. Now run start.bat
pause
