"""Personal data export: the user's plans as JSON, each with its GPX file."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.gpx.service import build_gpx
from montaro_api.modules.plans.schema import PLANS


def _iso(value: Any) -> str:
    return str(value.isoformat().replace("+00:00", "Z"))


def _trip(trip: dict[str, Any] | None) -> dict[str, Any] | None:
    if trip is None:
        return None
    times = {k: _iso(trip[k]) if trip.get(k) else None for k in ("departure_at", "return_at")}
    return {**trip, **times}


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    rows = [
        r async for r in db[PLANS].find({"user_id": user_id}).sort([("created_at", 1), ("_id", 1)])
    ]
    return {
        "plans": [
            {
                "id": str(r["_id"]),
                "name": r["name"],
                "description": r["description"],
                "profile": r["profile"],
                "activity": r.get("activity"),
                "trip": _trip(r.get("trip")),
                "camps": r.get("camps", []),
                "waypoints": r["waypoints"],
                "geometry": r["geometry"],
                "stats": r["stats"],
                "visibility": r["visibility"],
                "created_at": _iso(r["created_at"]),
                "updated_at": _iso(r["updated_at"]),
                "gpx": build_gpx(r["name"], r["geometry"], r["waypoints"]),
            }
            for r in rows
        ]
    }
