"""Fixed-window rate limit: 429 with Retry-After."""

from typing import Any

import pytest
from fastapi import APIRouter, Depends, FastAPI
from httpx import AsyncClient
from montaro_api.core.ratelimit import rate_limit
from montaro_api.main import include_api_router

router = APIRouter(prefix="/test-ratelimit")


@router.get("/limited", dependencies=[Depends(rate_limit("test", limit=3, window_s=60))])
async def limited() -> dict[str, str]:
    return {"ok": "yes"}


@pytest.fixture(autouse=True)
def _routes(app: FastAPI) -> None:
    include_api_router(app, router)


async def test_rate_limit_returns_429_with_retry_after(client: AsyncClient) -> None:
    for _ in range(3):
        assert (await client.get("/api/v1/test-ratelimit/limited")).status_code == 200
    response = await client.get("/api/v1/test-ratelimit/limited")
    assert response.status_code == 429
    assert response.json()["error"]["code"] == "rate_limited"
    assert 1 <= int(response.headers["Retry-After"]) <= 60


async def test_rate_limit_counts_per_client(client: AsyncClient, fake_redis: Any) -> None:
    for _ in range(3):
        await client.get("/api/v1/test-ratelimit/limited")
    keys = await fake_redis.keys("rl:test:*")
    assert len(keys) == 1
