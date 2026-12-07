"""The `alerts` tile layer holds only active alerts."""

import math
from datetime import UTC, datetime, timedelta
from typing import Any

import mapbox_vector_tile  # type: ignore[import-untyped]
from factories import user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database

from .conftest import ADMIN_URL, LAT, LON, make_alert, point


def tile_of(lon: float, lat: float, z: int) -> tuple[int, int]:
    n = 2**z
    x = int((lon + 180) / 360 * n)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return x, y


async def fetch(client: AsyncClient, z: int = 12) -> dict[str, Any]:
    x, y = tile_of(LON, LAT + 0.01, z)
    response = await client.get(f"/api/v1/tiles/alerts/{z}/{x}/{y}.mvt")
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/vnd.mapbox-vector-tile"
    decoded: dict[str, Any] = mapbox_vector_tile.decode(response.content)
    return decoded


async def test_only_active_alerts_are_in_the_tile(
    client: AsyncClient, db: Database, login_as: Any
) -> None:
    await login_as(await user_factory(db), roles=["editor"])
    now = datetime.now(UTC)
    active = await make_alert(client, title={"ro": "Activă", "en": "Active"}, severity="critical")
    no_en = await make_alert(client, title={"ro": "Fără engleză", "en": None}, geometry=point(30))
    manual = await make_alert(client)
    await client.post(f"{ADMIN_URL}/{manual['id']}/expire")
    await make_alert(
        client,
        valid_from=(now - timedelta(days=2)).isoformat(),
        valid_until=(now - timedelta(days=1)).isoformat(),
    )
    await make_alert(client, valid_from=(now + timedelta(days=1)).isoformat())

    layer = (await fetch(client))["alerts"]
    by_id = {f["properties"]["alert_id"]: f["properties"] for f in layer["features"]}
    assert set(by_id) == {active["id"], no_en["id"]}
    assert by_id[active["id"]] == {
        "alert_id": active["id"],
        "type": "closure",
        "severity": "critical",
        "title_ro": "Activă",
        "title_en": "Active",
    }
    assert "title_en" not in by_id[no_en["id"]]


async def test_tile_without_alerts_is_empty(client: AsyncClient, db: Database) -> None:
    assert (await fetch(client)).get("alerts", {"features": []})["features"] == []


async def test_line_and_polygon_alerts_are_clipped_into_the_tile(
    client: AsyncClient, db: Database, login_as: Any
) -> None:
    await login_as(await user_factory(db), roles=["editor"])
    line = {"type": "LineString", "coordinates": [[LON, LAT], [LON + 0.01, LAT + 0.02]]}
    polygon = {
        "type": "Polygon",
        "coordinates": [[[LON, LAT], [LON + 0.01, LAT], [LON + 0.01, LAT + 0.01], [LON, LAT]]],
    }
    await make_alert(client, geometry=line)
    await make_alert(client, geometry=polygon)
    kinds = {f["geometry"]["type"] for f in (await fetch(client, 14))["alerts"]["features"]}
    assert kinds == {"LineString", "Polygon"}


async def test_bad_tile_coordinates(client: AsyncClient, db: Database) -> None:
    assert (await client.get("/api/v1/tiles/alerts/2/9/0.mvt")).status_code == 404
