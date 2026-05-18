"""
Build script — InvestApp portable
Usage :
  python build.py            # Build pour la plateforme courante
  python build.py --clean    # Nettoie dist/ et build/ avant
"""
import sys
import os
import shutil
import subprocess
import argparse
from pathlib import Path

ROOT = Path(__file__).parent
FRONTEND = ROOT / "frontend"
FRONTEND_DIST = FRONTEND / "dist"
BACKEND = ROOT / "backend"


def run(cmd: list[str], cwd: Path = ROOT, check: bool = True) -> int:
    print(f"\n>>> {' '.join(str(c) for c in cmd)}")
    result = subprocess.run(cmd, cwd=cwd)
    if check and result.returncode != 0:
        print(f"ERREUR — code {result.returncode}")
        sys.exit(result.returncode)
    return result.returncode


def step_clean():
    for d in [ROOT / "dist", ROOT / "build"]:
        if d.exists():
            print(f"Suppression de {d}")
            shutil.rmtree(d)


def step_frontend_install():
    node_modules = FRONTEND / "node_modules"
    if not node_modules.exists():
        print("Installation des dépendances npm…")
        run(["npm", "install"], cwd=FRONTEND)


def step_frontend_build():
    print("Build du frontend Vite…")
    run(["npm", "run", "build"], cwd=FRONTEND)
    if not FRONTEND_DIST.exists():
        print("ERREUR : frontend/dist introuvable après le build")
        sys.exit(1)
    print(f"Frontend buildé : {FRONTEND_DIST}")


def step_backend_deps():
    print("Vérification des dépendances Python…")
    # Installe pyinstaller si absent
    run([sys.executable, "-m", "pip", "install", "--quiet",
         "pyinstaller", "pyinstaller-hooks-contrib"], check=False)


def step_pyinstaller():
    print("Packaging PyInstaller…")
    run([sys.executable, "-m", "PyInstaller",
         "--clean", "--noconfirm",
         str(ROOT / "invest_app.spec")],
        cwd=ROOT)


def step_verify():
    dist = ROOT / "dist"
    if sys.platform == "win32":
        exe = dist / "InvestApp.exe"
    elif sys.platform == "darwin":
        exe = dist / "InvestApp.app"
    else:
        exe = dist / "InvestApp"

    if exe.exists():
        size_mb = sum(f.stat().st_size for f in exe.rglob("*") if f.is_file()) / 1e6 \
            if exe.is_dir() else exe.stat().st_size / 1e6
        print(f"\n✅  Build réussi : {exe}  ({size_mb:.0f} MB)")
    else:
        print(f"\n⚠️  Fichier attendu introuvable : {exe}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--clean", action="store_true", help="Nettoie avant de builder")
    parser.add_argument("--skip-frontend", action="store_true", help="Ne rebuilde pas le frontend")
    args = parser.parse_args()

    print(f"=== Build InvestApp — {sys.platform} ===\n")

    if args.clean:
        step_clean()

    if not args.skip_frontend:
        step_frontend_install()
        step_frontend_build()
    elif not FRONTEND_DIST.exists():
        print("ERREUR : frontend/dist absent. Relancez sans --skip-frontend.")
        sys.exit(1)

    step_backend_deps()
    step_pyinstaller()
    step_verify()


if __name__ == "__main__":
    main()
