@echo off
start "AirStroke backend" cmd /k "cd /d ""%~dp0backend"" && .venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
start "AirStroke frontend" cmd /k "cd /d ""%~dp0frontend"" && npm run dev"
timeout /t 6 >nul
start http://localhost:5173
