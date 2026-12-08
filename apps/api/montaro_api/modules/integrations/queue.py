"""Putting jobs on the arq queue; a FastAPI dependency so tests can replace it."""

from collections.abc import Awaitable, Callable

from arq import create_pool
from arq.connections import ArqRedis, RedisSettings

from montaro_api.core.config import get_settings

Enqueue = Callable[..., Awaitable[None]]

_pool: ArqRedis | None = None


async def _enqueue(function: str, *args: str) -> None:
    global _pool
    if _pool is None:
        _pool = await create_pool(RedisSettings.from_dsn(get_settings().redis_url))
    await _pool.enqueue_job(function, *args)


async def get_enqueue() -> Enqueue:
    return _enqueue
