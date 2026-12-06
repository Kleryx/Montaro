"""Fixed-window rate limiting in Redis."""

import time
from collections.abc import Awaitable, Callable
from typing import Annotated

from fastapi import Depends, Request
from redis.asyncio import Redis
from redis.exceptions import RedisError

from montaro_api.core.errors import AppError
from montaro_api.core.redis import redis_client
from montaro_api.core.security import CurrentUser, get_current_user_optional


def rate_limit(key: str, limit: int, window_s: int) -> Callable[..., Awaitable[None]]:
    """Allow `limit` requests per `window_s` seconds per user (or client IP when anonymous)."""

    async def dependency(
        request: Request,
        redis: Annotated[Redis, Depends(redis_client)],
        user: Annotated[CurrentUser | None, Depends(get_current_user_optional)],
    ) -> None:
        identity = str(user.id) if user else (request.client.host if request.client else "unknown")
        now = int(time.time())
        bucket = f"rl:{key}:{identity}:{now // window_s}"
        try:
            count = await redis.incr(bucket)
            if count == 1:
                await redis.expire(bucket, window_s)
        except RedisError as exc:
            raise AppError("provider_unavailable", 503, "Rate limiter unavailable.") from exc
        if count > limit:
            retry_after = max(window_s - now % window_s, 1)
            raise AppError(
                "rate_limited",
                429,
                "Too many requests.",
                headers={"Retry-After": str(retry_after)},
            )

    return dependency
