@echo off
title Invest App — Launcher

echo.
echo  ====================================
echo   Invest App — Lancement local
echo  ====================================
echo.

:: Backend
echo  [1/2] Demarrage du backend (port 8000)...
start "Backend — FastAPI" cmd /k "cd /d "%~dp0backend" && echo Backend pret sur http://localhost:8000 && echo Swagger : http://localhost:8000/docs && echo. && "%~dp0.venv\Scripts\uvicorn.exe" app.main:app --reload --port 8000"

:: Petite pause pour laisser le backend démarrer
timeout /t 3 /nobreak >nul

:: Frontend
echo  [2/2] Demarrage du frontend (port 5173)...
start "Frontend — Vite" cmd /k "cd /d "%~dp0frontend" && echo Frontend pret sur http://localhost:5173 && echo. && npm run dev"

:: Ouverture du navigateur après 5 secondes
timeout /t 5 /nobreak >nul
echo.
echo  Ouverture du navigateur...
start "" "http://localhost:5173"

echo.
echo  Les deux serveurs tournent dans leurs fenetres respectives.
echo  Fermez ces fenetres pour arreter les serveurs.
echo.
pause
