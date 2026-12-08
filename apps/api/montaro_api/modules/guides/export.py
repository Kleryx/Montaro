"""Personal data export: the user's guide profile, public or not."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.guides.schema import GUIDE_PROFILES


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    doc = await db[GUIDE_PROFILES].find_one({"_id": user_id})
    if doc is None:
        return {"guide_profile": None}
    return {
        "guide_profile": {
            "display_name": doc["display_name"],
            "bio": doc["bio"],
            "languages": doc["languages"],
            "area_ids": [str(i) for i in doc["area_ids"]],
            "certifications_text": doc["certifications_text"],
            "contact_url": doc["contact_url"],
            "public": doc["public"],
            "created_at": doc["created_at"].isoformat().replace("+00:00", "Z"),
            "updated_at": doc["updated_at"].isoformat().replace("+00:00", "Z"),
        }
    }
