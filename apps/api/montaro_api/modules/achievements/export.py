"""Personal data export: the achievements the user unlocked and when."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.achievements.schema import USER_ACHIEVEMENTS


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    rows = await db[USER_ACHIEVEMENTS].find({"user_id": user_id}).sort("unlocked_at", 1).to_list(None)
    return {
        "achievements": [
            {
                "achievement_id": r["achievement_id"],
                "unlocked_at": r["unlocked_at"].isoformat(),
            }
            for r in rows
        ]
    }
