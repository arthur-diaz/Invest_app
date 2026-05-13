@echo off
title InvestIQ ^| Frontend :5173
color 0D
cd /d "%~dp0..\frontend"
echo.
echo  ----------------------------------------
echo   InvestIQ - Frontend React
echo   http://localhost:5173
echo   Ctrl+C pour arreter
echo  ----------------------------------------
echo.
npm run dev
