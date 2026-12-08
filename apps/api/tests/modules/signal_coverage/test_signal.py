"""Consent, submission, daily aggregation with the 5-user threshold, retention and tiles."""

import math
import uuid
from datetime import UTC, datetime
from typing import Any

import mapbox_vector_tile  # type: ignore[import-untyped]
import pytest
from factories import user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.modules.signal_coverage.delete import delete_user_data
from montaro_api.modules.signal_coverage.jobs import CRON_JOBS, JOBS
from montaro_api.modules.signal_coverage.schema import (
    SIGNAL_CELLS,
    SIGNAL_CONSENTS,
    SIGNAL_SAMPLES,
)
from montaro_api.modules.signal_coverage.service import aggregate, user_hash

from .conftest import CONSENT, LAT, LON, SAMPLES, sample, seed


def tile_of(lon: float, lat: float, z: int) -> tuple[int, int]:
    n = 2**z
    x = int((lon + 180) / 360 * n)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return x, y


async def fetch(client: AsyncClient, z: int = 12) -> list[dict[str, Any]]:
    x, y = tile_of(LON, LAT, z)
    response = await client.get(f"/api/v1/tiles/signal/{z}/{x}/{y}.mvt")
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/vnd.mapbox-vector-tile"
    decoded = mapbox_vector_tile.decode(response.content)
    features: list[dict[str, Any]] = decoded.get("signal_cells", {"features": []})["features"]
    return features


async def test_without_consent_submission_is_forbidden(
    client: AsyncClient, db: Database, login_as: Any
) -> None:
    await login_as(await user_factory(db))
    response = await client.post(SAMPLES, json={"samples": [sample()]})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "consent_required"
    assert await db[SIGNAL_SAMPLES].count_documents({}) == 0


async def test_with_consent_samples_are_stored_without_the_user_id(
    client: AsyncClient, db: Database, login_as: Any
) -> None:
    user = await user_factory(db)
    await login_as(user)
    assert (await client.post(CONSENT, json={"enabled": True})).json() == {"enabled": True}
    response = await client.post(SAMPLES, json={"samples": [sample(), sample(network_type="none")]})
    assert response.status_code == 204
    stored = [s async for s in db[SIGNAL_SAMPLES].find()]
    assert len(stored) == 2
    assert {s["user_hash"] for s in stored} == {user_hash(user["_id"])}
    assert all(user["_id"].bytes not in bytes(s["user_hash"]) for s in stored)
    assert all("user_id" not in s for s in stored)
    assert stored[0]["carrier"] == "226-01"


async def test_bad_payloads_are_rejected(client: AsyncClient, db: Database, login_as: Any) -> None:
    await login_as(await user_factory(db))
    await client.post(CONSENT, json={"enabled": True})
    assert (await client.post(SAMPLES, json={"samples": []})).status_code == 422
    assert (await client.post(SAMPLES, json={"samples": [sample()] * 501})).status_code == 422
    assert (
        await client.post(SAMPLES, json={"samples": [sample(network_type="6g")]})
    ).status_code == 422
    assert (
        await client.post(SAMPLES, json={"samples": [sample(signal_level=5)]})
    ).status_code == 422
    assert (
        await client.post(SAMPLES, json={"samples": [sample(carrier_mcc_mnc="x")]})
    ).status_code == 422
    future = await client.post(SAMPLES, json={"samples": [sample(minutes_ago=-10)]})
    assert future.json()["error"]["code"] == "invalid_recorded_at"
    old = await client.post(SAMPLES, json={"samples": [sample(minutes_ago=31 * 24 * 60)]})
    assert old.status_code == 422
    nulls = sample(signal_level=None, carrier_mcc_mnc=None)
    assert (await client.post(SAMPLES, json={"samples": [nulls]})).status_code == 204


async def test_not_configured_is_an_explicit_error(
    client: AsyncClient, db: Database, login_as: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    from montaro_api.modules.signal_coverage.settings import get_signal_coverage_settings

    monkeypatch.setenv("MONTARO_SIGNAL_COVERAGE_USER_HASH_SECRET", "")
    get_signal_coverage_settings.cache_clear()
    await login_as(await user_factory(db))
    response = await client.post(CONSENT, json={"enabled": True})
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "provider_not_configured"
    assert await db[SIGNAL_CONSENTS].count_documents({}) == 0


async def test_withdrawing_consent_deletes_the_users_samples_only(
    client: AsyncClient, db: Database, login_as: Any
) -> None:
    user = await user_factory(db)
    await login_as(user)
    await client.post(CONSENT, json={"enabled": True})
    await client.post(SAMPLES, json={"samples": [sample(), sample()]})
    await seed(db, users=2)  # other users' samples stay
    assert await db[SIGNAL_SAMPLES].count_documents({}) == 4
    assert (await client.post(CONSENT, json={"enabled": False})).json() == {"enabled": False}
    assert await db[SIGNAL_SAMPLES].count_documents({}) == 2
    assert await db[SIGNAL_SAMPLES].count_documents({"user_hash": user_hash(user["_id"])}) == 0
    response = await client.post(SAMPLES, json={"samples": [sample()]})
    assert response.json()["error"]["code"] == "consent_required"


async def test_aggregation_keeps_only_cells_with_five_users(db: Database) -> None:
    await seed(db, users=5, per_user=2, network="4g")
    await seed(db, users=2, network="none")  # same 2 users as above, so still 5 distinct
    await seed(db, users=4, lon=26.0, lat=45.8)  # another cell, only 4 users
    result = await aggregate(db)
    assert result["cells"] == 1
    cells = [c async for c in db[SIGNAL_CELLS].find()]
    assert len(cells) == 1
    cell = cells[0]
    assert (cell["samples"], cell["users"]) == (12, 5)
    assert cell["has_data_share"] == pytest.approx(83.3, abs=0.1)
    assert cell["geom"]["type"] == "Polygon"


async def test_data_share_counts_3g_or_better(db: Database) -> None:
    for network in ("2g", "3g", "4g", "5g", "none"):
        await seed(db, users=5, network=network)
    await aggregate(db)
    cell = await db[SIGNAL_CELLS].find_one()
    assert cell is not None
    assert cell["has_data_share"] == 60.0
    assert cell["samples"] == 25


async def test_cells_below_threshold_are_removed_on_the_next_run(db: Database) -> None:
    await seed(db, users=5)
    await aggregate(db)
    assert await db[SIGNAL_CELLS].count_documents({}) == 1
    await db[SIGNAL_SAMPLES].delete_many({})
    await seed(db, users=3)
    result = await aggregate(db)
    assert result["cells_removed"] == 1
    assert await db[SIGNAL_CELLS].count_documents({}) == 0


async def test_old_raw_samples_are_deleted_but_the_window_is_180_days(db: Database) -> None:
    await seed(db, users=5, days_ago=10)
    await seed(db, users=1, days_ago=31)
    await seed(db, users=1, days_ago=200)
    result = await aggregate(db)
    assert result["samples_deleted"] == 2
    assert await db[SIGNAL_SAMPLES].count_documents({}) == 5
    cell = await db[SIGNAL_CELLS].find_one()
    assert cell is not None
    # The 31-day sample is still inside the 180-day window (deleted right after); 200 days is not.
    assert cell["samples"] == 6


async def test_tiles_serve_only_cells_with_five_users(client: AsyncClient, db: Database) -> None:
    await seed(db, users=5)
    await seed(db, users=3, lon=25.60, lat=45.40)
    await aggregate(db)
    # A cell under the threshold that got into the collection by mistake is still hidden.
    await db[SIGNAL_CELLS].insert_one(
        {
            "_id": "881e526b07fffff-bad",
            "geom": {
                "type": "Polygon",
                "coordinates": [
                    [[LON, LAT], [LON + 0.01, LAT], [LON + 0.01, LAT + 0.01], [LON, LAT]]
                ],
            },
            "has_data_share": 100.0,
            "samples": 3,
            "users": 3,
            "updated_at": datetime.now(UTC),
        }
    )
    for z in (8, 12, 14):
        features = await fetch(client, z)
        assert len(features) == 1, z
        properties = features[0]["properties"]
        assert properties["users"] == 5
        assert properties["samples"] == 5
        assert properties["has_data_share"] == 100.0
        assert properties["h3"].startswith("881e")
        assert set(properties) == {"h3", "has_data_share", "samples", "users"}


async def test_tiles_are_empty_without_data_and_limited_to_zoom_8_14(
    client: AsyncClient, db: Database
) -> None:
    assert await fetch(client) == []
    assert (await client.get("/api/v1/tiles/signal/7/70/45.mvt")).status_code == 404
    assert (await client.get("/api/v1/tiles/signal/15/1/1.mvt")).status_code == 404
    assert (await client.get("/api/v1/tiles/signal/8/999/0.mvt")).status_code == 404


async def test_delete_user_data_removes_samples_and_consent(
    client: AsyncClient, db: Database, login_as: Any
) -> None:
    user = await user_factory(db)
    await login_as(user)
    await client.post(CONSENT, json={"enabled": True})
    await client.post(SAMPLES, json={"samples": [sample()]})
    await seed(db, users=1)
    await delete_user_data(db, user["_id"])
    assert await db[SIGNAL_CONSENTS].count_documents({"_id": user["_id"]}) == 0
    assert await db[SIGNAL_SAMPLES].count_documents({}) == 1
    await delete_user_data(db, uuid.uuid4())  # unknown user: nothing happens


def test_the_daily_job_is_declared() -> None:
    assert [job.__name__ for job in JOBS] == ["aggregate_signal_cells"]
    assert len(CRON_JOBS) == 1
