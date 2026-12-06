"""GET /api/v1/health, /api/v1/health/ready and /api/v1/health/warm."""

import asyncio
import hashlib
import random
import time
from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from montaro_api.core.config import get_settings
from montaro_api.core.db import get_session
from montaro_api.core.redis import redis_client

CHECK_TIMEOUT_S = 3.0

# Fixed workload sizes: the warm-up endpoint is public, so callers cannot make it heavier.
WARM_HASH_ROUNDS = 20_000
WARM_PRIME_LIMIT = 50_000
WARM_SORT_SIZE = 50_000

router = APIRouter(prefix="/health", tags=["health"])


class Health(BaseModel):
    status: str
    version: str


class Readiness(BaseModel):
    database: str
    redis: str


class Warm(BaseModel):
    status: str
    database: str
    redis: str
    hash_digest: str
    primes_below_limit: int
    sorted_checksum: int
    elapsed_ms: float


@router.get("", response_model=Health)
async def health() -> Health:
    return Health(status="ok", version=get_settings().montaro_git_sha or "dev")


def _count_primes(limit: int) -> int:
    sieve = bytearray([1]) * limit
    sieve[0:2] = b"\x00\x00"
    for i in range(2, int(limit**0.5) + 1):
        if sieve[i]:
            sieve[i * i :: i] = bytearray(len(range(i * i, limit, i)))
    return sum(sieve)


def _cpu_work() -> tuple[str, int, int]:
    """A small, bounded CPU workload (a few tens of ms) so a keep-alive ping does real work."""
    digest = b"montaro"
    for _ in range(WARM_HASH_ROUNDS):
        digest = hashlib.sha256(digest).digest()
    primes = _count_primes(WARM_PRIME_LIMIT)
    rng = random.Random(42)  # noqa: S311 - deterministic test data, not cryptography
    values = sorted(rng.randrange(1_000_000) for _ in range(WARM_SORT_SIZE))
    checksum = sum(values[::1000])
    return digest.hex(), primes, checksum


async def _check_components(session: AsyncSession, redis: Redis) -> dict[str, str]:
    async def check_db() -> None:
        await session.execute(text("SELECT 1"))

    async def check_redis() -> None:
        await redis.ping()

    result = {}
    for name, check in (("database", check_db), ("redis", check_redis)):
        try:
            await asyncio.wait_for(check(), timeout=CHECK_TIMEOUT_S)
            result[name] = "ok"
        except Exception:  # noqa: BLE001 - any failure means the component is down
            result[name] = "error"
    return result


@router.get("/warm", response_model=Warm, responses={503: {"model": Warm}})
async def warm(
    session: Annotated[AsyncSession, Depends(get_session)],
    redis: Annotated[Redis, Depends(redis_client)],
) -> JSONResponse:
    """Keep-alive target for an external pinger: bounded CPU work plus a DB and Redis check."""
    started = time.perf_counter()
    digest, primes, checksum = await asyncio.to_thread(_cpu_work)
    components = await _check_components(session, redis)
    ok = all(v == "ok" for v in components.values())
    body = Warm(
        status="ok" if ok else "degraded",
        database=components["database"],
        redis=components["redis"],
        hash_digest=digest,
        primes_below_limit=primes,
        sorted_checksum=checksum,
        elapsed_ms=round((time.perf_counter() - started) * 1000, 2),
    )
    return JSONResponse(body.model_dump(), status_code=200 if ok else 503)


@router.get("/ready", response_model=Readiness, responses={503: {"model": Readiness}})
async def ready(
    session: Annotated[AsyncSession, Depends(get_session)],
    redis: Annotated[Redis, Depends(redis_client)],
) -> JSONResponse:
    result = await _check_components(session, redis)
    status = 200 if all(v == "ok" for v in result.values()) else 503
    return JSONResponse(result, status_code=status)
