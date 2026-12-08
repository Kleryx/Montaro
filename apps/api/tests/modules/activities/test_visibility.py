"""Who sees an activity: private ones are `404` for others, shared ones pass through the privacy
zones of their owner. These tests need MongoDB: they run in CI."""

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from factories import user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.modules.privacy.schema import PRIVACY_ZONES
from pyproj import Geod

from .conftest import LAT, LON, body, north_track

URL = "/api/v1/activities"
LoginAs = Any
GEOD = Geod(ellps="WGS84")

pytestmark = pytest.mark.usefixtures("db")


async def add_zone(db: Database, user: Document, *, north_m: float, radius_m: float) -> None:
    lon, lat, _ = GEOD.fwd(LON, LAT, 0.0, north_m)
    await db[PRIVACY_ZONES].insert_one(
        {
            "_id": uuid.uuid4(),
            "user_id": user["_id"],
            "label": "Cabana",
            "center": {"type": "Point", "coordinates": [lon, lat]},
            "radius_m": radius_m,
            "created_at": datetime(2026, 5, 1, tzinfo=UTC),
        }
    )


async def owner_with_activity(
    client: AsyncClient, db: Database, login_as: LoginAs, **extra: Any
) -> tuple[Document, dict[str, Any]]:
    owner = await user_factory(db)
    await login_as(owner)
    points = north_track(200, ele=lambda d: 1000 + 0.05 * d)  # 2 km north of the start
    response = await client.post(URL, json=body(points, **extra))
    assert response.status_code == 201
    return owner, response.json()


async def test_a_new_activity_is_private_and_hidden_from_others(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    _, activity = await owner_with_activity(client, db, login_as)
    assert activity["visibility"] == "private"
    await login_as(await user_factory(db))
    response = await client.get(f"{URL}/{activity['id']}")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
    # the same answer as for an id that does not exist
    missing = await client.get(f"{URL}/{uuid.uuid4()}")
    assert missing.json()["error"]["message"] == response.json()["error"]["message"]


async def test_others_cannot_change_or_delete_it_even_when_shared(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    _, activity = await owner_with_activity(client, db, login_as, visibility="link")
    await login_as(await user_factory(db))
    url = f"{URL}/{activity['id']}"
    assert (await client.patch(url, json={"name": "Furat"})).status_code == 404
    assert (await client.delete(url)).status_code == 404
    assert (await client.get(url)).status_code == 200  # still there, unchanged


async def test_others_do_not_find_it_in_their_list(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await owner_with_activity(client, db, login_as, visibility="public")
    await login_as(await user_factory(db))
    assert (await client.get(URL)).json() == {"items": [], "next_cursor": None}


@pytest.mark.parametrize("visibility", ["link", "public"])
async def test_another_user_sees_a_shared_activity_without_the_zone_points(
    client: AsyncClient, db: Database, login_as: LoginAs, visibility: str
) -> None:
    owner, activity = await owner_with_activity(client, db, login_as, visibility=visibility)
    await client.patch(f"{URL}/{activity['id']}", json={"notes": "Poteca spre cabană."})
    await add_zone(db, owner, north_m=0, radius_m=500)  # home: the first 500 m
    mine = (await client.get(f"{URL}/{activity['id']}")).json()

    await login_as(await user_factory(db))
    seen = (await client.get(f"{URL}/{activity['id']}")).json()

    def north_of_zone(lat: float) -> bool:
        return GEOD.inv(LON, LAT, LON, lat)[2] > 499

    # the owner sees everything, including the notes
    assert mine["notes"] == "Poteca spre cabană."
    assert len(mine["geometry"]["coordinates"]) == 2
    assert mine["profile"]["distances_m"][0] == 0.0
    # the others see nothing from inside the zone and no notes
    assert seen["notes"] is None
    assert all(north_of_zone(lat) for _, lat in seen["geometry"]["coordinates"])
    assert len(seen["profile"]["distances_m"]) < len(mine["profile"]["distances_m"])
    assert seen["profile"]["distances_m"][0] > 499
    assert len(seen["profile"]["distances_m"]) == len(seen["profile"]["elevations_m"])
    assert seen["visibility"] == visibility
    assert seen["distance_m"] == mine["distance_m"]


async def test_the_owner_sees_everything_with_zones(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    owner, activity = await owner_with_activity(client, db, login_as)
    await add_zone(db, owner, north_m=0, radius_m=500)
    mine = (await client.get(f"{URL}/{activity['id']}")).json()
    assert mine == activity
    assert mine["profile"]["distances_m"][0] == 0.0


async def test_an_activity_made_private_again_disappears_for_others(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    owner, activity = await owner_with_activity(client, db, login_as, visibility="link")
    await login_as(await user_factory(db))
    assert (await client.get(f"{URL}/{activity['id']}")).status_code == 200
    await login_as(owner)
    await client.patch(f"{URL}/{activity['id']}", json={"visibility": "private"})
    await login_as(await user_factory(db))
    assert (await client.get(f"{URL}/{activity['id']}")).status_code == 404
