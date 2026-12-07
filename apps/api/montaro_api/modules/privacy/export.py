"""Personal data export: the user's privacy zones."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.privacy.service import list_zones


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    return {
        "privacy_zones": [
            {
                "id": str(z["_id"]),
                "label": z["label"],
                "center": list(z["center"]["coordinates"]),
                "radius_m": z["radius_m"],
                "created_at": z["created_at"].isoformat().replace("+00:00", "Z"),
            }
            for z in await list_zones(db, user_id)
        ]
    }
