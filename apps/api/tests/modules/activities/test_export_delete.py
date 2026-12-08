"""Personal data export (JSON plus GPX with the raw points) and account deletion.
These tests need MongoDB: they run in CI."""

import uuid
from typing import Any

import pytest
from defusedxml import ElementTree
from factories import user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.modules.activities.delete import delete_user_data
from montaro_api.modules.activities.export import build_gpx, export_user_data
from montaro_api.modules.activities.schema import ACTIVITIES, ACTIVITY_TRACKS

from .conftest import T0_MS, body, north_track

URL = "/api/v1/activities"
GPX = "{http://www.topografix.com/GPX/1/1}"
LoginAs = Any

pytestmark = pytest.mark.usefixtures("db")


async def add(client: AsyncClient, login_as: LoginAs, user: Document, **extra: Any) -> str:
    await login_as(user)
    points = north_track(30, ele=lambda d: 1000 + d / 10)
    points.insert(5, [25.9, 45.9, None, points[5][3], 80.0])  # poor accuracy, kept in the GPX
    response = await client.post(URL, json=body(points, **extra))
    assert response.status_code == 201
    return str(response.json()["id"])


async def test_export_has_the_activities_and_the_raw_points_as_gpx(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await user_factory(db)
    other = await user_factory(db)
    activity_id = await add(client, login_as, user, name="Spre Omu")
    await add(client, login_as, other)

    data = await export_user_data(db, user["_id"])
    assert [a["id"] for a in data["activities"]] == [activity_id]
    exported = data["activities"][0]
    assert exported["name"] == "Spre Omu"
    assert exported["visibility"] == "private"
    assert exported["source"] == "recorded"
    assert exported["distance_m"] == pytest.approx(300, abs=0.1)
    assert exported["geometry"]["type"] == "LineString"
    assert exported["started_at"].endswith("Z")

    root = ElementTree.fromstring(exported["gpx"])
    points = root.findall(f".//{GPX}trkpt")
    assert len(points) == 32  # every raw point, the one of poor accuracy included
    assert (float(points[5].attrib["lon"]), float(points[5].attrib["lat"])) == (25.9, 45.9)
    assert float(points[0].find(f"{GPX}ele").text) == 1000.0  # type: ignore[union-attr]
    assert points[1].find(f"{GPX}time") is not None
    assert points[5].find(f"{GPX}ele") is None  # no elevation was recorded: none is invented
    assert root.find(f".//{GPX}trk/{GPX}name").text == "Spre Omu"  # type: ignore[union-attr]


async def test_export_of_a_user_without_activities_is_empty(db: Database) -> None:
    user = await user_factory(db)
    assert await export_user_data(db, user["_id"]) == {"activities": []}


def test_the_gpx_keeps_the_time_of_each_point() -> None:
    xml = build_gpx(
        "Test", [(25.0, 45.0, None, T0_MS, None), (25.0, 45.001, 1200.0, T0_MS + 8000, 5.0)]
    )
    times = [t.text for t in ElementTree.fromstring(xml).findall(f".//{GPX}time")]
    assert times[-2:] == ["2026-05-28T20:26:40Z", "2026-05-28T20:26:48Z"]


async def test_delete_removes_the_activities_and_tracks_of_the_user_only(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await user_factory(db)
    other = await user_factory(db)
    await add(client, login_as, user)
    await add(client, login_as, user)
    kept = await add(client, login_as, other)

    await delete_user_data(db, user["_id"])
    assert await db[ACTIVITIES].count_documents({"user_id": user["_id"]}) == 0
    assert await db[ACTIVITIES].count_documents({"_id": uuid.UUID(kept)}) == 1
    assert await db[ACTIVITY_TRACKS].count_documents({}) == 1
    track = await db[ACTIVITY_TRACKS].find_one({})
    assert track is not None and track["activity_id"] == uuid.UUID(kept)
