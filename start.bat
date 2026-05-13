@echo off
title InvestIQ — Launcher
color 0A

echo.
echo  ==========================================
echo    InvestIQ - Demarrage de l'application
echo  ==========================================
echo.

echo  [1/2] Lancement du backend FastAPI...
start "InvestIQ - Backend API :8000" "%~dp0scripts\backend.bat"

timeout /t 2 /nobreak >nul

echo  [2/2] Lancement du frontend React...
start "InvestIQ - Frontend :5173" "%~dp0scripts\frontend.bat"

echo.
echo  ==========================================
echo    Les deux serveurs sont lances !
echo.
echo    Backend  ->  http://localhost:8000
echo    Frontend ->  http://localhost:5173
echo    Swagger  ->  http://localhost:8000/docs
echo.
echo    Ctrl+C dans chaque fenetre pour arreter.
echo  ==========================================
echo.
pause
