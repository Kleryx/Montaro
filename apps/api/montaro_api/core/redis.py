"""Shared Redis client."""

from functools import lru_cache

from redis.asyncio import Redis

from montaro_api.core.config import get_settings


@lru_cache
def get_redis() -> Redis:
    client: Redis = Redis.from_url(get_settings().redis_url, decode_responses=True)
    return client


async def redis_client() -> Redis:
    """FastAPI dependency (overridden in tests with fakeredis)."""
    return get_redis()
