# -*- mode: python ; coding: utf-8 -*-
"""
PyInstaller spec — InvestApp
Build :
  Windows : pyinstaller invest_app.spec
  Mac     : pyinstaller invest_app.spec
"""
import sys
from pathlib import Path

ROOT = Path(".").resolve()
FRONTEND_DIST = ROOT / "frontend" / "dist"

a = Analysis(
    [str(ROOT / "launcher.py")],
    pathex=[str(ROOT)],
    binaries=[],
    datas=[
        # Frontend statique buildé par Vite
        (str(FRONTEND_DIST), "frontend/dist"),
        # Migrations Alembic si présentes
        (str(ROOT / "backend" / "alembic.ini"),  "backend")
            if (ROOT / "backend" / "alembic.ini").exists() else (".", "."),
    ],
    hiddenimports=[
        # uvicorn internals
        "uvicorn.lifespan.on",
        "uvicorn.lifespan.off",
        "uvicorn.protocols.http.auto",
        "uvicorn.protocols.http.h11_impl",
        "uvicorn.protocols.websockets.auto",
        "uvicorn.loops.auto",
        "uvicorn.loops.asyncio",
        "uvicorn.logging",
        # FastAPI / starlette
        "starlette.routing",
        "starlette.staticfiles",
        # SQLAlchemy
        "sqlalchemy.dialects.sqlite",
        "sqlalchemy.ext.asyncio",
        "aiosqlite",
        # Data
        "pandas._libs.tslibs.np_datetime",
        "pandas._libs.tslibs.timedeltas",
        "pandas._libs.tslibs.nattype",
        "pandas._libs.tslibs.timestamps",
        "pandas._libs.skiplist",
        "numpy",
        # yfinance / requests
        "requests",
        "urllib3",
        "charset_normalizer",
        # pydantic
        "pydantic.deprecated.class_validators",
        "pydantic.v1",
        # misc
        "diskcache",
        "pkg_resources",
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        "tkinter", "matplotlib", "PyQt5", "PyQt6", "wx",
        "test", "unittest", "doctest",
    ],
    noarchive=False,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="InvestApp",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=False,          # Pas de fenêtre terminal sur Windows
    disable_windowed_traceback=False,
    argv_emulation=False,   # Mac : laisser False
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=None,              # Remplacer par "assets/icon.ico" (Win) / "assets/icon.icns" (Mac)
)

# Mac : crée un .app bundle
if sys.platform == "darwin":
    app_bundle = BUNDLE(
        exe,
        name="InvestApp.app",
        icon=None,
        bundle_identifier="com.investapp.local",
        info_plist={
            "CFBundleShortVersionString": "1.0.0",
            "NSHighResolutionCapable": True,
        },
    )
