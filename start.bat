@echo off
start "AirStroke backend" /d "%~dp0backend" cmd /k .venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
start "AirStroke frontend" /d "%~dp0frontend" cmd /k npm run dev
timeout /t 6 >nul
start http://localhost:5173
