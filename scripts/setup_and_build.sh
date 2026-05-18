#!/bin/bash
set -e

echo ""
echo "  ============================================="
echo "    InvestApp — Setup complet + Build"
echo "  ============================================="
echo ""

# ── Vérifications préalables ──────────────────────────────────────────────────

if ! command -v python3 &>/dev/null && ! command -v python &>/dev/null; then
    echo "[ERREUR] Python n'est pas installé."
    echo "Sur Mac : brew install python  ou  https://python.org"
    exit 1
fi

PYTHON=$(command -v python3 || command -v python)

if ! command -v node &>/dev/null; then
    echo "[ERREUR] Node.js n'est pas installé."
    echo "Sur Mac : brew install node  ou  https://nodejs.org"
    exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# ── 1. Créer le venv Python ───────────────────────────────────────────────────
echo "[1/5] Création de l'environnement Python..."
if [ ! -d ".venv" ]; then
    $PYTHON -m venv .venv
else
    echo "      Venv existant, on continue."
fi

source .venv/bin/activate

# ── 2. Installer les dépendances Python ──────────────────────────────────────
echo "[2/5] Installation des dépendances Python..."
pip install --quiet -r backend/requirements.txt

# ── 3. Installer les dépendances npm ─────────────────────────────────────────
echo "[3/5] Installation des dépendances npm..."
cd frontend && npm install --silent && cd ..

# ── 4. Build frontend ────────────────────────────────────────────────────────
echo "[4/5] Build frontend React..."
cd frontend && npm run build && cd ..

# ── 5. Packaging PyInstaller ─────────────────────────────────────────────────
echo "[5/5] Packaging (peut prendre 2-3 minutes)..."
pip install --quiet pyinstaller
python -m PyInstaller --clean --noconfirm invest_app.spec

# ── Résultat ─────────────────────────────────────────────────────────────────
echo ""
if [ -d "dist/InvestApp.app" ]; then
    echo "  ============================================="
    echo "    Succès !"
    echo "    Executable : dist/InvestApp.app"
    echo "    Drag-le dans /Applications ou double-clique."
    echo "  ============================================="
elif [ -f "dist/InvestApp" ]; then
    echo "  Succès ! Executable : dist/InvestApp"
    chmod +x dist/InvestApp
else
    echo "  [ERREUR] Build échoué. Consulte les logs ci-dessus."
    exit 1
fi
