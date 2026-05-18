import sys
import os
from pathlib import Path
from pydantic_settings import BaseSettings
from typing import List
import json


def _app_data_dir() -> Path:
    """Répertoire de données writable : ~/.invest_app en mode bundle, ./data en dev."""
    if getattr(sys, "frozen", False):
        d = Path.home() / ".invest_app"
    else:
        d = Path(__file__).parent.parent.parent / "data"
    d.mkdir(parents=True, exist_ok=True)
    return d


_DATA = _app_data_dir()


class Settings(BaseSettings):
    DATABASE_URL: str      = f"sqlite+aiosqlite:///{_DATA / 'invest.db'}"
    CACHE_DIR: str         = str(_DATA / "cache")
    CACHE_TTL_PRICES: int  = 900
    CACHE_TTL_FUNDAMENTALS: int = 86400
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ]
    LOG_LEVEL: str = "INFO"

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"

    @classmethod
    def parse_cors_origins(cls, v):
        if isinstance(v, str):
            try:
                return json.loads(v)
            except Exception:
                return [v]
        return v


settings = Settings()
