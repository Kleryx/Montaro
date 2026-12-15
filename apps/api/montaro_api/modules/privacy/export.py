"""Personal data export: the user's privacy zones and the trail heat consent."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.privacy.schema import MEMBER_OPT_INS, PLAN_BADGE_OPT_INS, TRAIL_HEAT_OPT_INS
from montaro_api.modules.privacy.service import list_zones


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    opt_in = await db[TRAIL_HEAT_OPT_INS].find_one({"_id": user_id})
    return {
        "member_listing_public": await db[MEMBER_OPT_INS].find_one({"_id": user_id}) is not None,
        "plan_badge_public": await db[PLAN_BADGE_OPT_INS].find_one({"_id": user_id}) is not None,
        "trail_heat_opt_in": {
            "enabled": opt_in is not None,
            "since": opt_in["created_at"].isoformat().replace("+00:00", "Z") if opt_in else None,
        },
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
