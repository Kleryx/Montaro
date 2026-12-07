"""Personal data export: the user's trips with their days, as stored."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.trips.schema import TRIPS


def _iso(value: Any) -> str:
    return str(value.isoformat().replace("+00:00", "Z"))


def _id(value: Any) -> str | None:
    return None if value is None else str(value)


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    rows = [
        r async for r in db[TRIPS].find({"user_id": user_id}).sort([("created_at", 1), ("_id", 1)])
    ]
    return {
        "trips": [
            {
                "id": str(r["_id"]),
                "name": r["name"],
                "start_date": r["start_date"],
                "days": [
                    {
                        "day_number": d["day_number"],
                        "plan_id": _id(d["plan_id"]),
                        "trail_id": _id(d["trail_id"]),
                        "overnight_poi_id": _id(d["overnight_poi_id"]),
                        "notes": d["notes"],
                    }
                    for d in r["days"]
                ],
                "created_at": _iso(r["created_at"]),
                "updated_at": _iso(r["updated_at"]),
            }
            for r in rows
        ]
    }
