"""GET /api/v1/health and /api/v1/health/ready."""

from typing import Any

import pytest
from httpx import AsyncClient
from redis.exceptions import ConnectionError as RedisConnectionError
from sqlalchemy.ext.asyncio import AsyncSession


async def test_health(client: AsyncClient) -> None:
    response = await client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": "dev"}


async def test_ready_ok(client: AsyncClient, db_session: AsyncSession) -> None:
    response = await client.get("/api/v1/health/ready")
    assert response.status_code == 200
    assert response.json() == {"database": "ok", "redis": "ok"}


async def test_ready_redis_down(
    client: AsyncClient, db_session: AsyncSession, fake_redis: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def down() -> None:
        raise RedisConnectionError("redis is down")

    monkeypatch.setattr(fake_redis, "ping", down)
    response = await client.get("/api/v1/health/ready")
    assert response.status_code == 503
    assert response.json() == {"database": "ok", "redis": "error"}


async def test_warm_ok(client: AsyncClient, db_session: AsyncSession) -> None:
    response = await client.get("/api/v1/health/warm")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["database"] == "ok"
    assert body["redis"] == "ok"
    assert body["primes_below_limit"] == 5133  # number of primes below 50 000
    assert len(body["hash_digest"]) == 64
    assert body["elapsed_ms"] >= 0


async def test_warm_redis_down(
    client: AsyncClient, db_session: AsyncSession, fake_redis: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def down() -> None:
        raise RedisConnectionError("redis is down")

    monkeypatch.setattr(fake_redis, "ping", down)
    response = await client.get("/api/v1/health/warm")
    assert response.status_code == 503
    assert response.json()["status"] == "degraded"
    assert response.json()["redis"] == "error"
