"""Personal data export: the events the user proposed."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.events.schema import EVENTS


def _iso(value: Any) -> str:
    return str(value.isoformat().replace("+00:00", "Z"))


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    rows = [r async for r in db[EVENTS].find({"user_id": user_id}).sort("created_at", 1)]
    return {
        "events": [
            {
                "id": str(r["_id"]),
                "title": r["title"],
                "kind": r["kind"],
                "starts_on": r["starts_on"].date().isoformat(),
                "ends_on": r["ends_on"].date().isoformat() if r["ends_on"] else None,
                "place_name": r["place_name"],
                "geometry": r["geometry"],
                "organizer_name": r["organizer_name"],
                "official_url": r["official_url"],
                "description": r["description"],
                "status": r["status"],
                "created_at": _iso(r["created_at"]),
            }
            for r in rows
        ]
    }
