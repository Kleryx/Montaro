"""The daily cost ceiling of the whole app: every AI call adds its estimated cost; past the
ceiling, AI search falls back to the regular search and the assistant answers
`503 ai_budget_exhausted`.

The cost is stored in Redis in millionths of a lei, per UTC day, shared by every AI feature.
"""

from datetime import UTC, datetime
from typing import Any

from redis.asyncio import Redis
from redis.exceptions import RedisError

from montaro_api.core.errors import AppError
from montaro_api.core.logging import get_logger
from montaro_api.modules.ai_search.settings import AiSettings

log = get_logger("montaro.ai_budget")

MICRO = 1_000_000
TOKENS_PER_PRICE_UNIT = 1_000_000


def spent_key(now: datetime) -> str:
    return f"ai_budget:spent:{now:%Y%m%d}"


def estimate_cost_lei(settings: AiSettings, usage: Any) -> float | None:
    """Cost of one call from the provider's `usage` block; `None` when it cannot be known."""
    price_in, price_out = settings.input_price_lei_per_mtok, settings.output_price_lei_per_mtok
    if price_in is None or price_out is None or not isinstance(usage, dict):
        return None
    tokens_in = usage.get("input_tokens")
    tokens_out = usage.get("output_tokens")
    if not isinstance(tokens_in, int) or not isinstance(tokens_out, int):
        return None
    # Cached and cache-writing input tokens are billed too; count them at the input price.
    for extra in ("cache_creation_input_tokens", "cache_read_input_tokens"):
        value = usage.get(extra)
        if isinstance(value, int):
            tokens_in += value
    return (tokens_in * price_in + tokens_out * price_out) / TOKENS_PER_PRICE_UNIT


async def spent_today_lei(redis: Redis, now: datetime | None = None) -> float:
    try:
        raw = await redis.get(spent_key(now or datetime.now(UTC)))
    except RedisError as exc:
        raise AppError("provider_unavailable", 503, "Budget counter unavailable.") from exc
    return int(raw) / MICRO if raw else 0.0


async def is_exhausted(redis: Redis, settings: AiSettings, now: datetime | None = None) -> bool:
    """True once today's estimated cost reached the daily budget; always False without one."""
    if settings.daily_budget_lei is None:
        return False
    return await spent_today_lei(redis, now) >= settings.daily_budget_lei


async def record_call(
    redis: Redis, settings: AiSettings, usage: Any, now: datetime | None = None
) -> None:
    """Adds the cost of one call to today's total. A no-op without a budget."""
    if settings.daily_budget_lei is None:
        return
    cost = estimate_cost_lei(settings, usage)
    if cost is None:
        log.warning("ai_budget_cost_unknown")
        return
    key = spent_key(now or datetime.now(UTC))
    try:
        await redis.incrby(key, round(cost * MICRO))
        await redis.expire(key, 2 * 86400)
    except RedisError as exc:
        raise AppError("provider_unavailable", 503, "Budget counter unavailable.") from exc


def budget_exhausted_error() -> AppError:
    return AppError(
        "ai_budget_exhausted", 503, "The daily AI budget is used up; try again tomorrow."
    )
