import json
import hashlib
import logging
from ..config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()


class CacheInterface:
    def get(self, key: str):
        raise NotImplementedError

    def set(self, key: str, value, ttl: int):
        raise NotImplementedError

    def delete(self, key: str):
        raise NotImplementedError

    @staticmethod
    def make_key(*args) -> str:
        raw = "_".join(str(a) for a in args)
        return hashlib.md5(raw.encode()).hexdigest()


class DiskCache(CacheInterface):
    def __init__(self, cache_dir: str):
        import diskcache
        self._cache = diskcache.Cache(cache_dir)
        logger.info(f"Cache diskcache initialisé : {cache_dir}")

    def get(self, key: str):
        value = self._cache.get(key)
        if value is not None:
            logger.debug(f"Cache HIT : {key}")
        return value

    def set(self, key: str, value, ttl: int):
        self._cache.set(key, value, expire=ttl)
        logger.debug(f"Cache SET : {key} (TTL={ttl}s)")

    def delete(self, key: str):
        self._cache.delete(key)


class RedisCache(CacheInterface):
    def __init__(self, redis_url: str):
        import redis as redis_lib
        self._client = redis_lib.from_url(redis_url, decode_responses=True)
        logger.info("Cache Redis initialisé")

    def get(self, key: str):
        try:
            value = self._client.get(key)
            if value:
                logger.debug(f"Cache HIT : {key}")
                return json.loads(value)
            return None
        except Exception as e:
            logger.warning(f"Redis GET erreur : {e}")
            return None

    def set(self, key: str, value, ttl: int):
        try:
            self._client.setex(key, ttl, json.dumps(value, default=str))
            logger.debug(f"Cache SET : {key} (TTL={ttl}s)")
        except Exception as e:
            logger.warning(f"Redis SET erreur : {e}")

    def delete(self, key: str):
        try:
            self._client.delete(key)
        except Exception as e:
            logger.warning(f"Redis DELETE erreur : {e}")


def get_cache() -> CacheInterface:
    if settings.REDIS_URL:
        return RedisCache(settings.REDIS_URL)
    return DiskCache(settings.CACHE_DIR)


cache = get_cache()
