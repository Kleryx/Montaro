"""Personal data export: the marking reports the user wrote."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.marking_reports.schema import MARKING_REPORTS


def _iso(value: Any) -> str:
    return str(value.isoformat().replace("+00:00", "Z"))


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    rows = [r async for r in db[MARKING_REPORTS].find({"user_id": user_id}).sort("created_at", 1)]
    return {
        "marking_reports": [
            {
                "id": str(r["_id"]),
                "trail_id": str(r["trail_id"]) if r["trail_id"] else None,
                "geometry": r["geometry"],
                "kind": r["kind"],
                "text": r["text"],
                "observed_on": r["observed_on"].date().isoformat(),
                "status": r["status"],
                "created_at": _iso(r["created_at"]),
            }
            for r in rows
        ]
    }
