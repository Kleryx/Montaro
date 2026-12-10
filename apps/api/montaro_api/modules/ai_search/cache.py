"""Answers to identical questions are reused for 24 hours (`MONTARO_AI_CACHE_TTL_S`).

Only the model's output (the validated filters) is cached, never trails: results are read from
the database on every request. The key is the normalized question, the interface language and the
model, so changing the model starts with an empty cache. A Redis failure only skips the cache.
"""

import hashlib
import json
from dataclasses import dataclass
from typing import Any

from redis.asyncio import Redis
from redis.exceptions import RedisError

from montaro_api.core.logging import get_logger
from montaro_api.core.text import normalize
from montaro_api.modules.ai_search.schemas import AiFilters, clean_unsupported

log = get_logger("montaro.ai_search")


@dataclass(frozen=True)
class CachedExtraction:
    filters: AiFilters
    unsupported: list[str]
    provider: str
    model: str


def cache_key(query: str, locale: str, model: str) -> str:
    text = normalize(query) or ""
    digest = hashlib.sha256(f"{locale}\n{model}\n{text}".encode()).hexdigest()
    return f"ai_search:cache:{digest}"


async def get_cached(redis: Redis, key: str) -> CachedExtraction | None:
    try:
        raw = await redis.get(key)
    except RedisError:
        log.warning("ai_search_cache_unavailable")
        return None
    if not raw:
        return None
    try:
        data: Any = json.loads(raw)
        return CachedExtraction(
            filters=AiFilters.model_validate(data["filters"]),
            unsupported=clean_unsupported(data["unsupported"]),
            provider=str(data["provider"]),
            model=str(data["model"]),
        )
    except (ValueError, KeyError, TypeError):
        return None


async def put_cached(redis: Redis, key: str, entry: CachedExtraction, ttl_s: int) -> None:
    value = json.dumps(
        {
            "filters": entry.filters.as_dict(),
            "unsupported": entry.unsupported,
            "provider": entry.provider,
            "model": entry.model,
        },
        ensure_ascii=False,
    )
    try:
        await redis.set(key, value, ex=ttl_s)
    except RedisError:
        log.warning("ai_search_cache_unavailable")
