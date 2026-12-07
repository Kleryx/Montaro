"""Personal data export: the trail reports the user wrote."""

import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.trail_reports.schema import TRAIL_REPORTS


def _iso(value: Any) -> str:
    return str(value.isoformat().replace("+00:00", "Z"))


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    rows = [r async for r in db[TRAIL_REPORTS].find({"author_id": user_id}).sort("created_at", 1)]
    slugs = {
        t["_id"]: t["slug"]
        async for t in db[m.TRAILS].find(
            {"_id": {"$in": [r["trail_id"] for r in rows]}}, {"slug": 1}
        )
    }
    return {
        "trail_reports": [
            {
                "id": str(r["_id"]),
                "trail_id": str(r["trail_id"]),
                "trail_slug": slugs.get(r["trail_id"]),
                "hiked_on": r["hiked_on"].date().isoformat(),
                "conditions": r["conditions"],
                "text": r["text"],
                "status": r["status"],
                "created_at": _iso(r["created_at"]),
            }
            for r in rows
        ]
    }
