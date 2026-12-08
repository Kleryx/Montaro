"""POST/GET/PATCH/DELETE /api/v1/activities: creation, idempotency, validation, listing.
These tests need MongoDB: they run in CI (and locally with `make dev`)."""

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from factories import trail_factory, user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.modules.activities.processing import unpack_points
from montaro_api.modules.activities.schema import ACTIVITIES, ACTIVITY_TRACKS
from montaro_api.modules.plans.schema import PLANS
from pymongo.errors import DuplicateKeyError, WriteError

from .conftest import T0_MS, body, north_track

URL = "/api/v1/activities"
LoginAs = Any

pytestmark = pytest.mark.usefixtures("db")


def climb(distance: float) -> float:
    return 1000 + 0.05 * distance


async def logged_in(db: Database, login_as: LoginAs) -> Document:
    user = await user_factory(db)
    await login_as(user)
    return user


def error(response: Any) -> dict[str, Any]:
    result: dict[str, Any] = response.json()["error"]
    return result


async def test_requires_login(client: AsyncClient) -> None:
    activity_id = uuid.uuid4()
    assert (await client.post(URL, json=body(north_track(10)))).status_code == 401
    assert (await client.get(URL)).status_code == 401
    assert (await client.get(f"{URL}/{activity_id}")).status_code == 401
    assert (await client.patch(f"{URL}/{activity_id}", json={"name": "x"})).status_code == 401
    assert (await client.delete(f"{URL}/{activity_id}")).status_code == 401


async def test_create_returns_the_activity_with_its_figures(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    payload = body(north_track(200, ele=climb))
    response = await client.post(URL, json=payload)
    assert response.status_code == 201
    activity = response.json()
    assert activity["name"] == "Spre Omu"
    assert activity["type"] == "hiking"
    assert activity["visibility"] == "private"  # private unless the user chooses otherwise
    assert activity["source"] == "recorded"
    assert activity["distance_m"] == pytest.approx(2000, abs=0.1)
    assert activity["elapsed_time_s"] == 1600
    assert activity["moving_time_s"] == 1600
    assert 90 <= activity["ascent_m"] <= 100
    assert activity["descent_m"] == 0
    assert activity["elevation_source"] == "gps"
    assert [s["km"] for s in activity["splits"]] == [1, 2]
    assert activity["geometry"]["type"] == "LineString"
    assert activity["profile"]["distances_m"][-1] == pytest.approx(2000, abs=0.1)
    assert "positions" not in activity["profile"]
    assert activity["trail"] is None
    assert activity["notes"] is None
    assert set(activity) == {
        "id", "name", "type", "started_at", "distance_m", "moving_time_s", "elapsed_time_s",
        "ascent_m", "descent_m", "max_ele_m", "visibility", "source", "geometry", "profile",
        "splits", "trail", "elevation_source", "notes",
    }  # fmt: skip
    assert (await client.get(f"{URL}/{activity['id']}")).json() == activity


async def test_the_raw_points_are_stored_compressed(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    points = north_track(50)
    points.insert(10, [25.9, 45.9, None, points[10][3], 99.0])  # poor accuracy: still kept raw
    activity = (await client.post(URL, json=body(points))).json()
    track = await db[ACTIVITY_TRACKS].find_one({"activity_id": uuid.UUID(activity["id"])})
    assert track is not None
    assert isinstance(track["points"], bytes)
    stored = unpack_points(track["points"])
    assert len(stored) == 52
    assert stored[10][:2] == (25.9, 45.9)


async def test_the_same_client_id_returns_the_existing_activity(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await logged_in(db, login_as)
    payload = body(north_track(100))
    first = await client.post(URL, json=payload)
    again = await client.post(URL, json={**payload, "name": "Alt nume"})
    assert (first.status_code, again.status_code) == (201, 200)
    assert again.json() == first.json()  # the existing one, unchanged
    assert await db[ACTIVITIES].count_documents({"user_id": user["_id"]}) == 1
    assert await db[ACTIVITY_TRACKS].count_documents({}) == 1


async def test_the_same_client_id_of_another_user_is_a_new_activity(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    payload = body(north_track(100))
    await logged_in(db, login_as)
    assert (await client.post(URL, json=payload)).status_code == 201
    await logged_in(db, login_as)
    assert (await client.post(URL, json=payload)).status_code == 201
    assert await db[ACTIVITIES].count_documents({}) == 2


async def test_the_unique_index_rejects_a_duplicate_client_id(db: Database) -> None:
    user = await user_factory(db)
    client_id = uuid.uuid4()
    stamp = datetime(2026, 5, 1, tzinfo=UTC)
    base = {
        "user_id": user["_id"], "client_id": client_id, "type": "hiking", "name": "A",
        "started_at": stamp, "finished_at": stamp, "distance_m": 1.0, "moving_time_s": 1,
        "elapsed_time_s": 1, "ascent_m": None, "descent_m": None, "min_ele_m": None,
        "max_ele_m": None, "visibility": "private", "source": "recorded", "notes": None,
        "trail_id": None, "plan_id": None,
        "geometry": {"type": "LineString", "coordinates": [[25.0, 45.0], [25.1, 45.1]]},
        "profile": {"distances_m": [0.0], "elevations_m": [None], "positions": [[25.0, 45.0]]},
        "splits": [], "elevation_source": "gps", "created_at": stamp, "updated_at": stamp,
    }  # fmt: skip
    await db[ACTIVITIES].insert_one({"_id": uuid.uuid4(), **base})
    with pytest.raises(DuplicateKeyError):
        await db[ACTIVITIES].insert_one({"_id": uuid.uuid4(), **base})


async def test_the_validator_rejects_an_unknown_type(db: Database) -> None:
    user = await user_factory(db)
    stamp = datetime(2026, 5, 1, tzinfo=UTC)
    doc = {
        "_id": uuid.uuid4(), "user_id": user["_id"], "client_id": uuid.uuid4(), "type": "flying",
        "name": "A", "started_at": stamp, "finished_at": stamp, "distance_m": 1.0,
        "moving_time_s": 1, "elapsed_time_s": 1, "visibility": "private", "source": "recorded",
        "geometry": {"type": "LineString", "coordinates": [[25.0, 45.0], [25.1, 45.1]]},
        "profile": {"distances_m": [], "elevations_m": []}, "splits": [],
        "elevation_source": "gps", "created_at": stamp, "updated_at": stamp,
    }  # fmt: skip
    with pytest.raises(WriteError):
        await db[ACTIVITIES].insert_one(doc)


@pytest.mark.parametrize(
    "change",
    [
        {"type": "flying"},
        {"name": ""},
        {"name": "x" * 121},
        {"client_id": "not-a-uuid"},
        {"visibility": "everyone"},
        {"started_at": "yesterday"},
        {"points": [[25.0, 45.0, None, 1]]},  # four values instead of five
        {"points": [[200.0, 45.0, None, 1, None], [25.0, 45.0, None, 2, None]]},
        {"extra": 1},
    ],
)
async def test_invalid_bodies_are_validation_errors(
    client: AsyncClient, db: Database, login_as: LoginAs, change: dict[str, Any]
) -> None:
    await logged_in(db, login_as)
    response = await client.post(URL, json={**body(north_track(10)), **change})
    assert response.status_code == 422
    assert error(response)["code"] == "validation_error"


async def test_more_than_100000_points_are_a_validation_error(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    points = [[25.0, 45.0, None, i, None] for i in range(100_001)]
    response = await client.post(URL, json=body(points))
    assert response.status_code == 422
    assert error(response)["code"] == "validation_error"


async def test_too_few_points(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    user = await logged_in(db, login_as)
    still = [[25.0, 45.0, None, T0_MS + i, None] for i in range(5)]  # never moves
    cases = [
        {**body(north_track(1)), "points": []},
        body(north_track(10)[:1]),
        body(north_track(10, accuracy=40.0)),  # every point of poor accuracy
        body(still),
    ]
    for payload in cases:
        response = await client.post(URL, json=payload)
        assert response.status_code == 422
        assert error(response)["code"] == "too_few_points"
    assert await db[ACTIVITIES].count_documents({"user_id": user["_id"]}) == 0


def plan_document(user_id: uuid.UUID) -> Document:
    stamp = datetime(2026, 5, 1, tzinfo=UTC)
    return {
        "_id": uuid.uuid4(),
        "user_id": user_id,
        "name": "Plan",
        "description": None,
        "profile": "hiking",
        "waypoints": [],
        "geometry": {"type": "LineString", "coordinates": [[25.0, 45.0], [25.1, 45.1]]},
        "stats": {
            "length_m": 1000,
            "ascent_m": None,
            "descent_m": None,
            "duration_s": None,
            "min_ele_m": None,
            "max_ele_m": None,
        },
        "visibility": "private",
        "created_at": stamp,
        "updated_at": stamp,
    }


async def test_plan_and_trail_references(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await logged_in(db, login_as)
    other = await user_factory(db)
    trail = await trail_factory(db, name="Creasta Bucegilor")
    mine, theirs = plan_document(user["_id"]), plan_document(other["_id"])
    await db[PLANS].insert_many([mine, theirs])

    ok = await client.post(
        URL, json=body(north_track(20), plan_id=str(mine["_id"]), trail_id=str(trail["_id"]))
    )
    assert ok.status_code == 201
    assert ok.json()["trail"] == {"slug": trail["slug"], "name": "Creasta Bucegilor"}
    stored = await db[ACTIVITIES].find_one({"_id": uuid.UUID(ok.json()["id"])})
    assert stored is not None and stored["plan_id"] == mine["_id"]

    for extra in (
        {"trail_id": str(uuid.uuid4())},
        {"plan_id": str(uuid.uuid4())},
        {"plan_id": str(theirs["_id"])},  # the plan of someone else
    ):
        response = await client.post(URL, json=body(north_track(20), **extra))
        assert response.status_code == 422
        assert error(response)["code"] == "validation_error"


async def test_patch_changes_only_the_allowed_fields(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    created = (await client.post(URL, json=body(north_track(100)))).json()
    response = await client.patch(
        f"{URL}/{created['id']}",
        json={"name": "Nume nou", "notes": "A plouat.", "visibility": "link", "type": "running"},
    )
    assert response.status_code == 200
    updated = response.json()
    assert (updated["name"], updated["notes"], updated["visibility"], updated["type"]) == (
        "Nume nou", "A plouat.", "link", "running",
    )  # fmt: skip
    assert updated["distance_m"] == created["distance_m"]
    assert (await client.get(f"{URL}/{created['id']}")).json() == updated
    cleared = await client.patch(f"{URL}/{created['id']}", json={"notes": None})
    assert cleared.json()["notes"] is None


@pytest.mark.parametrize(
    "change",
    [
        {"name": None},
        {"type": None},
        {"visibility": None},
        {"name": ""},
        {"notes": "x" * 5001},
        {"distance_m": 5},
        {"source": "gpx"},
    ],
)
async def test_invalid_patches(
    client: AsyncClient, db: Database, login_as: LoginAs, change: dict[str, Any]
) -> None:
    await logged_in(db, login_as)
    created = (await client.post(URL, json=body(north_track(10)))).json()
    response = await client.patch(f"{URL}/{created['id']}", json=change)
    assert response.status_code == 422
    assert error(response)["code"] == "validation_error"


async def test_changing_to_a_fast_type_recomputes_the_moving_time(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    fast = north_track(100, step_m=20.0, step_s=1)  # 20 m/s
    created = (await client.post(URL, json=body(fast))).json()
    assert created["moving_time_s"] == 0  # hiking: above 15 m/s
    updated = (await client.patch(f"{URL}/{created['id']}", json={"type": "bicycle"})).json()
    assert updated["moving_time_s"] == 100


async def test_delete_removes_the_activity_and_its_track(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    created = (await client.post(URL, json=body(north_track(10)))).json()
    assert (await client.delete(f"{URL}/{created['id']}")).status_code == 204
    assert (await client.get(f"{URL}/{created['id']}")).status_code == 404
    assert (await client.delete(f"{URL}/{created['id']}")).status_code == 404
    assert await db[ACTIVITY_TRACKS].count_documents({}) == 0


async def test_unknown_ids_are_not_found(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    missing = uuid.uuid4()
    for response in (
        await client.get(f"{URL}/{missing}"),
        await client.patch(f"{URL}/{missing}", json={"name": "x"}),
        await client.delete(f"{URL}/{missing}"),
    ):
        assert response.status_code == 404
        assert error(response)["code"] == "not_found"


async def add_activity(
    client: AsyncClient, day: int, month: int = 6, year: int = 2026, **extra: Any
) -> dict[str, Any]:
    start = int(datetime(year, month, day, 8, tzinfo=UTC).timestamp() * 1000)
    points = north_track(20, t0_ms=start)
    response = await client.post(URL, json=body(points, **extra))
    assert response.status_code == 201
    result: dict[str, Any] = response.json()
    return result


async def test_list_is_paginated_most_recent_first_and_only_mine(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    other = await user_factory(db)
    await login_as(other)
    await add_activity(client, 1)
    await logged_in(db, login_as)
    first = await add_activity(client, 1)
    second = await add_activity(client, 2)
    third = await add_activity(client, 3)

    page = (await client.get(URL, params={"limit": 2})).json()
    assert [i["id"] for i in page["items"]] == [third["id"], second["id"]]
    assert page["next_cursor"]
    assert set(page["items"][0]) == {
        "id", "name", "type", "started_at", "distance_m", "moving_time_s", "elapsed_time_s",
        "ascent_m", "descent_m", "max_ele_m", "visibility", "source",
    }  # fmt: skip
    rest = (await client.get(URL, params={"limit": 2, "cursor": page["next_cursor"]})).json()
    assert [i["id"] for i in rest["items"]] == [first["id"]]
    assert rest["next_cursor"] is None


async def test_list_filters_by_year_and_type(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    old = await add_activity(client, 5, month=12, year=2025, type="running")
    new_hike = await add_activity(client, 5, month=1, year=2026)
    new_run = await add_activity(client, 6, month=1, year=2026, type="running")

    async def ids(**params: Any) -> list[str]:
        response = await client.get(URL, params=params)
        assert response.status_code == 200
        return [i["id"] for i in response.json()["items"]]

    assert await ids(year=2026) == [new_run["id"], new_hike["id"]]
    assert await ids(year=2025) == [old["id"]]
    assert await ids(type="running") == [new_run["id"], old["id"]]
    assert await ids(year=2026, type="hiking") == [new_hike["id"]]
    assert await ids(year=2024) == []
    assert (await client.get(URL, params={"type": "flying"})).status_code == 422
    assert (await client.get(URL, params={"limit": 101})).status_code == 422
    assert (await client.get(URL, params={"cursor": "nope"})).status_code == 422
