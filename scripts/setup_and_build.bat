@echo off
title InvestApp — Setup & Build
color 0A
echo.
echo  =============================================
echo    InvestApp — Setup complet + Build .exe
echo  =============================================
echo.

REM ── Vérifications préalables ──────────────────────────────────────────────

where python >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [ERREUR] Python n'est pas installé ou pas dans le PATH.
    echo Télécharge-le sur https://python.org
    pause & exit /b 1
)

where node >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [ERREUR] Node.js n'est pas installé ou pas dans le PATH.
    echo Télécharge-le sur https://nodejs.org
    pause & exit /b 1
)

REM ── 1. Créer le venv Python ───────────────────────────────────────────────
echo [1/5] Création de l'environnement Python...
if not exist ".venv" (
    python -m venv .venv
    if %ERRORLEVEL% neq 0 ( echo ERREUR venv & pause & exit /b 1 )
) else (
    echo       Venv existant, on continue.
)

REM ── 2. Installer les dépendances Python ───────────────────────────────────
echo [2/5] Installation des dépendances Python...
call .venv\Scripts\activate
pip install --quiet -r backend\requirements.txt
if %ERRORLEVEL% neq 0 ( echo ERREUR pip install & pause & exit /b 1 )

REM ── 3. Installer les dépendances npm ──────────────────────────────────────
echo [3/5] Installation des dépendances npm...
cd frontend
npm install --silent
if %ERRORLEVEL% neq 0 ( echo ERREUR npm install & pause & exit /b 1 )
cd ..

REM ── 4. Build frontend + exe ───────────────────────────────────────────────
echo [4/5] Build frontend React...
cd frontend
npm run build
if %ERRORLEVEL% neq 0 ( echo ERREUR npm build & pause & exit /b 1 )
cd ..

echo [5/5] Packaging en .exe (peut prendre 2-3 minutes)...
pip install --quiet pyinstaller
python -m PyInstaller --clean --noconfirm invest_app.spec

REM ── Résultat ──────────────────────────────────────────────────────────────
if exist "dist\InvestApp.exe" (
    echo.
    echo  ============================================
    echo    Succès !
    echo    Executable : dist\InvestApp.exe
    echo    Lance-le en double-cliquant dessus.
    echo  ============================================
) else (
    echo.
    echo  [ERREUR] Le build a échoué. Consulte les logs ci-dessus.
)

pause
