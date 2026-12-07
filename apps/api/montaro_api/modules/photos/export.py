"""Personal data export: the user's photos with the key of the 2048 px variant."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.photos import service
from montaro_api.modules.photos.schema import PHOTOS


def _iso(value: Any) -> str | None:
    return value.isoformat().replace("+00:00", "Z") if value else None


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    photos = [p async for p in db[PHOTOS].find({"author_id": user_id}).sort("created_at", 1)]
    return {
        "photos": [
            {
                "id": str(p["_id"]),
                "status": p["status"],
                "target": {"type": p["target_type"], "id": str(p["target_id"])},
                "caption": p["caption"],
                "alt_text": p["alt_text"],
                "location": p["location"]["coordinates"] if p["location"] else None,
                "taken_at": _iso(p["taken_at"]),
                "created_at": _iso(p["created_at"]),
                # Only processed photos have files; the object is in the media bucket.
                "large_2048_key": (
                    service.variant_key(p["_id"], "large_2048")
                    if p["status"] in ("visible", "pending_review")
                    else None
                ),
            }
            for p in photos
        ]
    }
