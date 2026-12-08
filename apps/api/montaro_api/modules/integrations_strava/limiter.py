"""The application-wide Strava limits: 200 requests per 15 minutes and 2000 per day.

Fixed windows in Redis (the same boundaries Strava uses: quarter hours and UTC days). `acquire`
counts a request before it is made and refuses when a window is full, so a burst of imports never
reaches Strava's `429`. The clock is a parameter so the thresholds can be checked with a fake one.
"""

import time
from collections.abc import Callable

from redis.asyncio import Redis
from redis.exceptions import RedisError

from montaro_api.modules.integrations.base import ProviderUnavailable

SHORT_LIMIT = 200
SHORT_WINDOW_S = 15 * 60
DAILY_LIMIT = 2000
DAY_S = 24 * 3600


class RateLimited(ProviderUnavailable):
    """A window is full; `retry_after_s` is the time until it resets."""

    def __init__(self, retry_after_s: int) -> None:
        super().__init__(f"strava rate limit reached, retry in {retry_after_s}s")
        self.retry_after_s = retry_after_s


def seconds_to_next_window(now: float | None = None) -> int:
    stamp = time.time() if now is None else now
    return int(SHORT_WINDOW_S - stamp % SHORT_WINDOW_S) + 1


class StravaLimiter:
    def __init__(self, redis: Redis, clock: Callable[[], float] = time.time) -> None:
        self._redis = redis
        self._clock = clock

    async def acquire(self) -> None:
        now = int(self._clock())
        short_key = f"strava:rl:15m:{now // SHORT_WINDOW_S}"
        day_key = f"strava:rl:day:{now // DAY_S}"
        try:
            short = int(await self._redis.incr(short_key))
            if short == 1:
                await self._redis.expire(short_key, SHORT_WINDOW_S)
            day = int(await self._redis.incr(day_key))
            if day == 1:
                await self._redis.expire(day_key, DAY_S)
        except RedisError as exc:
            raise ProviderUnavailable("rate limiter unavailable") from exc
        if short > SHORT_LIMIT:
            raise RateLimited(SHORT_WINDOW_S - now % SHORT_WINDOW_S)
        if day > DAILY_LIMIT:
            raise RateLimited(DAY_S - now % DAY_S)
