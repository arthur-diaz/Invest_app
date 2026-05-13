@echo off
title InvestIQ ^| Backend API :8000
color 0B
cd /d "%~dp0..\backend"
echo.
echo  ----------------------------------------
echo   InvestIQ - Backend FastAPI
echo   http://localhost:8000
echo   http://localhost:8000/docs  (Swagger)
echo   Ctrl+C pour arreter
echo  ----------------------------------------
echo.
"%~dp0..\.venv\Scripts\python.exe" -m uvicorn app.main:app --reload --port 8000
