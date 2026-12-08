"""`/metrics` exposes request metrics and operational gauges."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, get_db
from montaro_api.core.metrics import collect_operational_gauges
from montaro_api.main import create_app
from prometheus_client import generate_latest


class BrokenDb:
    """A database that does not answer."""

    async def command(self, *args: Any, **kwargs: Any) -> None:
        raise ConnectionError("down")


@pytest.fixture
async def offline_client() -> AsyncIterator[AsyncClient]:
    app: FastAPI = create_app()
    app.dependency_overrides[get_db] = lambda: BrokenDb()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as http:
        yield http


async def test_metrics_exposes_request_metrics(offline_client: AsyncClient) -> None:
    assert (await offline_client.get("/api/v1/health")).status_code == 200
    res = await offline_client.get("/metrics")
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/plain")
    body = res.text
    assert 'http_requests_total{handler="/api/v1/health",method="GET",status="2xx"}' in body
    assert "http_request_duration_highr_seconds_bucket" in body
    assert 'handler="/metrics"' not in body


async def test_metrics_reports_database_down(offline_client: AsyncClient) -> None:
    body = (await offline_client.get("/metrics")).text
    assert "montaro_db_up 0.0" in body
    assert "montaro_import_last_run_failed{" not in body


async def test_metrics_has_no_user_data(offline_client: AsyncClient) -> None:
    await offline_client.get("/api/v1/health?lat=45.4189&lon=25.5341")
    body = (await offline_client.get("/metrics")).text
    assert "45.4189" not in body and "lat=" not in body


async def test_metrics_not_in_openapi(offline_client: AsyncClient) -> None:
    spec = (await offline_client.get("/api/v1/openapi.json")).json()
    assert "/metrics" not in spec["paths"]


async def test_two_apps_do_not_clash() -> None:
    assert create_app() is not create_app()


async def test_import_gauges_use_the_latest_run_per_kind(db: Database) -> None:
    kinds = list(m.IMPORT_KINDS)
    older = m.new_document(
        m.IMPORT_RUNS,
        kind=kinds[0],
        status="succeeded",
        started_at=datetime(2026, 1, 1, tzinfo=UTC),
    )
    newer = m.new_document(
        m.IMPORT_RUNS, kind=kinds[0], status="failed", started_at=datetime(2026, 1, 2, tzinfo=UTC)
    )
    other = m.new_document(
        m.IMPORT_RUNS,
        kind=kinds[1],
        status="succeeded",
        started_at=datetime(2026, 1, 3, tzinfo=UTC),
    )
    await db[m.IMPORT_RUNS].insert_many([older, newer, other])
    text = generate_latest(await collect_operational_gauges(db)).decode()
    assert "montaro_db_up 1.0" in text
    assert f'montaro_import_last_run_failed{{kind="{kinds[0]}"}} 1.0' in text
    assert f'montaro_import_last_run_failed{{kind="{kinds[1]}"}} 0.0' in text
