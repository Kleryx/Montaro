"""Personal data export: the places the user marked as favourite."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.favorites.schema import FAVORITE_PLACES


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    rows = [r async for r in db[FAVORITE_PLACES].find({"user_id": user_id}).sort("saved_at", 1)]
    return {
        "favorite_places": [
            {
                "poi_id": str(r["poi_id"]),
                "saved_at": r["saved_at"].isoformat().replace("+00:00", "Z"),
            }
            for r in rows
        ]
    }
