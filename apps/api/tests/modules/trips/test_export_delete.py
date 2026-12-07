"""Personal data export and account deletion of trips."""

import uuid
from datetime import UTC, datetime

import pytest
from factories import user_factory
from montaro_api.core.db import Database
from montaro_api.modules.trips.delete import delete_user_data
from montaro_api.modules.trips.export import export_user_data
from montaro_api.modules.trips.schema import TRIPS

pytestmark = pytest.mark.usefixtures("db")


async def add_trip(db: Database, user_id: uuid.UUID, name: str, minute: int) -> uuid.UUID:
    trip_id = uuid.uuid4()
    stamp = datetime(2026, 5, 1, 10, minute, tzinfo=UTC)
    plan_id, poi_id = uuid.uuid4(), uuid.uuid4()
    await db[TRIPS].insert_one(
        {
            "_id": trip_id,
            "user_id": user_id,
            "name": name,
            "start_date": "2026-08-10",
            "days": [
                {
                    "day_number": 1,
                    "plan_id": plan_id,
                    "trail_id": None,
                    "overnight_poi_id": poi_id,
                    "notes": "Nota",
                },
                {
                    "day_number": 2,
                    "plan_id": None,
                    "trail_id": plan_id,
                    "overnight_poi_id": None,
                    "notes": None,
                },
            ],
            "created_at": stamp,
            "updated_at": stamp,
        }
    )
    return trip_id


async def test_export_has_the_trips_of_the_user_only(db: Database) -> None:
    user = await user_factory(db)
    other = await user_factory(db)
    first = await add_trip(db, user["_id"], "Prima", 0)
    second = await add_trip(db, user["_id"], "A doua", 5)
    await add_trip(db, other["_id"], "Al altcuiva", 1)

    data = await export_user_data(db, user["_id"])
    trips = data["trips"]
    assert [t["id"] for t in trips] == [str(first), str(second)]
    assert trips[0]["created_at"] == "2026-05-01T10:00:00Z"
    assert trips[0]["start_date"] == "2026-08-10"
    assert [d["day_number"] for d in trips[0]["days"]] == [1, 2]
    assert trips[0]["days"][0]["notes"] == "Nota"
    assert trips[0]["days"][0]["trail_id"] is None
    assert trips[0]["days"][1]["overnight_poi_id"] is None


async def test_export_of_a_user_without_trips_is_empty(db: Database) -> None:
    user = await user_factory(db)
    assert await export_user_data(db, user["_id"]) == {"trips": []}


async def test_delete_removes_only_the_trips_of_the_user(db: Database) -> None:
    user = await user_factory(db)
    other = await user_factory(db)
    await add_trip(db, user["_id"], "Prima", 0)
    kept = await add_trip(db, other["_id"], "Al altcuiva", 1)
    await delete_user_data(db, user["_id"])
    assert await db[TRIPS].count_documents({"user_id": user["_id"]}) == 0
    assert await db[TRIPS].count_documents({"_id": kept}) == 1
