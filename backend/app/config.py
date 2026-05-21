from pydantic_settings import BaseSettings
from functools import lru_cache
from typing import List, Optional
import json


class Settings(BaseSettings):
    DATABASE_URL: str = "sqlite+aiosqlite:///./data/invest.db"
    REDIS_URL: Optional[str] = None
    CACHE_DIR: str = "./data/cache"
    CACHE_TTL_PRICES: int = 900
    CACHE_TTL_FUNDAMENTALS: int = 86400
    CORS_ORIGINS: List[str] = ["http://localhost:5173"]
    LOG_LEVEL: str = "INFO"
    ENVIRONMENT: str = "development"
    FRED_API_KEY: Optional[str] = None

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


@lru_cache
def get_settings() -> Settings:
    return Settings()


# Backward-compat alias — préférer get_settings() dans le nouveau code
settings = get_settings()
