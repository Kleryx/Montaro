"""The `hazards` tile layer holds only visible, unexpired reports."""

import math
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import mapbox_vector_tile  # type: ignore[import-untyped]
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.modules.hazards.moderation import HANDLERS
from montaro_api.modules.hazards.schema import HAZARDS

from .conftest import LAT, LON, report, verified_user


def tile_of(lon: float, lat: float, z: int) -> tuple[int, int]:
    n = 2**z
    x = int((lon + 180) / 360 * n)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return x, y


async def fetch(client: AsyncClient, z: int = 12) -> dict[str, Any]:
    x, y = tile_of(LON, LAT, z)
    response = await client.get(f"/api/v1/tiles/hazards/{z}/{x}/{y}.mvt")
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/vnd.mapbox-vector-tile"
    decoded: dict[str, Any] = mapbox_vector_tile.decode(response.content)
    return decoded


async def test_only_active_reports_are_in_the_tile(
    client: AsyncClient, db: Database, login_as: Any
) -> None:
    await login_as(await verified_user(db))
    active = await report(client)
    hidden = await report(client, type="rockfall")
    expired = await report(client, type="other")
    await HANDLERS["hazard"].hide(db, uuid.UUID(hidden["id"]))
    await db[HAZARDS].update_one(
        {"_id": uuid.UUID(expired["id"])},
        {"$set": {"expires_at": datetime.now(UTC) - timedelta(minutes=1)}},
    )
    layer = (await fetch(client))["hazards"]
    assert [f["properties"]["hazard_id"] for f in layer["features"]] == [active["id"]]
    properties = layer["features"][0]["properties"]
    assert properties["type"] == "bear"
    assert properties["observed_at"] == active["observed_at"].replace("+00:00", "Z")


async def test_empty_tile_and_bad_coordinates(client: AsyncClient, db: Database) -> None:
    assert (await fetch(client)).get("hazards", {"features": []})["features"] == []
    assert (await client.get("/api/v1/tiles/hazards/2/9/0.mvt")).status_code == 404
