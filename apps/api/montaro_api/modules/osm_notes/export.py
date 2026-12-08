"""Personal data export: the OpenStreetMap notes the user sent (id and date only)."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.osm_notes.schema import OSM_NOTES
from montaro_api.modules.osm_notes.service import NOTE_URL


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    rows = [
        r
        async for r in db[OSM_NOTES]
        .find({"user_id": user_id, "note_id": {"$ne": None}})
        .sort("created_at", 1)
    ]
    return {
        "osm_notes": [
            {
                "note_id": r["note_id"],
                "url": NOTE_URL.format(note_id=r["note_id"]),
                "created_at": r["created_at"].isoformat().replace("+00:00", "Z"),
            }
            for r in rows
        ]
    }
