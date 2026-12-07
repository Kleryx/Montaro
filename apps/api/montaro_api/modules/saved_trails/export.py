"""Personal data export: the trails the user saved, with slug and date."""

import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.saved_trails.schema import SAVED_TRAILS


def _iso(value: Any) -> str:
    return str(value.isoformat().replace("+00:00", "Z"))


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    rows = [r async for r in db[SAVED_TRAILS].find({"user_id": user_id}).sort("saved_at", 1)]
    slugs = {
        t["_id"]: t["slug"]
        async for t in db[m.TRAILS].find(
            {"_id": {"$in": [r["trail_id"] for r in rows]}}, {"slug": 1}
        )
    }
    return {
        "saved_trails": [
            {
                "trail_id": str(r["trail_id"]),
                "slug": slugs.get(r["trail_id"]),
                "saved_at": _iso(r["saved_at"]),
            }
            for r in rows
        ]
    }
