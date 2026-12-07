"""Helpers for the trips tests: plans, trails and request bodies in the Bucegi area."""

import uuid
from datetime import UTC, datetime
from typing import Any

from factories import trail_factory
from montaro_api.core.db import Database, Document
from montaro_api.modules.plans.schema import PLANS
from montaro_api.modules.plans.service import compute_stats

# 0.00764 degrees of latitude are about 850 m.
GAP_DEG = 0.00764

DAY1 = [[25.40, 45.40, 1000.0], [25.41, 45.41, 1600.0]]
DAY2 = [[25.41, 45.41, 1600.0], [25.42, 45.42, 1300.0]]
DAY3 = [[25.42, 45.42 + GAP_DEG, 1300.0], [25.43, 45.43, 1900.0]]


async def add_plan(
    db: Database, user_id: uuid.UUID, coordinates: list[list[float]], **overrides: Any
) -> Document:
    stamp = datetime(2026, 5, 1, 10, 0, tzinfo=UTC)
    doc: Document = {
        "_id": uuid.uuid4(),
        "user_id": user_id,
        "name": "Plan de test",
        "description": None,
        "profile": "hiking",
        "waypoints": [{"lon": c[0], "lat": c[1]} for c in (coordinates[0], coordinates[-1])],
        "geometry": {"type": "LineString", "coordinates": coordinates},
        "stats": compute_stats(coordinates, "hiking").model_dump(),
        "visibility": "private",
        "created_at": stamp,
        "updated_at": stamp,
        **overrides,
    }
    await db[PLANS].insert_one(doc)
    return doc


async def add_trail(db: Database, coordinates: list[list[float]], **overrides: Any) -> Document:
    values: dict[str, Any] = {
        "geom": {"type": "MultiLineString", "coordinates": [[c[:2] for c in coordinates]]},
        "name": "Creasta Bucegilor",
        "length_m": 5000,
        "ascent_m": 600,
        "descent_m": 100,
        "duration_s": 7200,
    }
    return await trail_factory(db, **{**values, **overrides})


def trip_body(days: list[dict[str, Any]], **overrides: Any) -> dict[str, Any]:
    return {"name": "Creasta în 3 zile", "start_date": "2026-08-10", "days": days, **overrides}


def plan_day(number: int, plan: Document, **extra: Any) -> dict[str, Any]:
    return {"day_number": number, "plan_id": str(plan["_id"]), **extra}


def trail_day(number: int, trail: Document, **extra: Any) -> dict[str, Any]:
    return {"day_number": number, "trail_id": str(trail["_id"]), **extra}
