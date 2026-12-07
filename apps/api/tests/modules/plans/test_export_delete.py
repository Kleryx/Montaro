"""Personal data export (JSON + GPX) and account deletion of plans."""

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from factories import user_factory
from montaro_api.core.db import Database
from montaro_api.modules.plans.delete import delete_user_data
from montaro_api.modules.plans.export import export_user_data
from montaro_api.modules.plans.schema import PLANS
from montaro_api.modules.plans.service import compute_stats

from .conftest import COORDS, WAYPOINTS

pytestmark = pytest.mark.usefixtures("db")


async def add_plan(db: Database, user_id: uuid.UUID, name: str, minute: int) -> uuid.UUID:
    plan_id = uuid.uuid4()
    stamp = datetime(2026, 5, 1, 10, minute, tzinfo=UTC)
    await db[PLANS].insert_one(
        {
            "_id": plan_id,
            "user_id": user_id,
            "name": name,
            "description": None,
            "profile": "hiking",
            "waypoints": WAYPOINTS,
            "geometry": {"type": "LineString", "coordinates": COORDS},
            "stats": compute_stats(COORDS, "hiking").model_dump(),
            "visibility": "private",
            "created_at": stamp,
            "updated_at": stamp,
        }
    )
    return plan_id


async def test_export_has_json_and_gpx_for_every_plan(db: Database) -> None:
    user = await user_factory(db)
    other = await user_factory(db)
    first = await add_plan(db, user["_id"], "Spre Caraiman", 0)
    second = await add_plan(db, user["_id"], "Spre Omu", 5)
    await add_plan(db, other["_id"], "Al altcuiva", 1)

    data: dict[str, Any] = await export_user_data(db, user["_id"])
    plans = data["plans"]
    assert [p["id"] for p in plans] == [str(first), str(second)]
    assert plans[0]["created_at"] == "2026-05-01T10:00:00Z"
    assert plans[0]["stats"]["max_ele_m"] == 1500
    for plan in plans:
        assert plan["gpx"].startswith("<?xml")
        assert f"<name>{plan['name']}</name>" in plan["gpx"]
        assert "<trkpt" in plan["gpx"]
        assert "<ele>1250" in plan["gpx"]
        assert "OpenStreetMap" in plan["gpx"]


async def test_export_without_plans_is_empty(db: Database) -> None:
    user = await user_factory(db)
    assert await export_user_data(db, user["_id"]) == {"plans": []}


async def test_delete_removes_only_the_users_plans(db: Database) -> None:
    user = await user_factory(db)
    other = await user_factory(db)
    await add_plan(db, user["_id"], "Unu", 0)
    await add_plan(db, user["_id"], "Doi", 1)
    kept = await add_plan(db, other["_id"], "Rămâne", 2)

    await delete_user_data(db, user["_id"])
    assert await db[PLANS].count_documents({"user_id": user["_id"]}) == 0
    assert [d["_id"] async for d in db[PLANS].find({})] == [kept]
