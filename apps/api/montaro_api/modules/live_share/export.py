"""Personal data export: the user's shares, without positions, and when the fixed link was made."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.live_share.schema import LIVE_LINKS, LIVE_SHARES


def _iso(value: Any) -> str | None:
    return value.isoformat().replace("+00:00", "Z") if value else None


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    shares = [s async for s in db[LIVE_SHARES].find({"user_id": user_id}).sort("created_at", 1)]
    link = await db[LIVE_LINKS].find_one({"_id": user_id}, {"created_at": 1})
    return {
        # The fixed link only says since when it exists; its code is never stored in the clear.
        "live_link": {"created_at": _iso(link["created_at"])} if link else None,
        "live_shares": [
            {
                "id": str(s["_id"]),
                "label": s["label"],
                "plan_id": str(s["plan_id"]) if s["plan_id"] else None,
                "created_at": _iso(s["created_at"]),
                "expires_at": _iso(s["expires_at"]),
                "ended_at": _iso(s["ended_at"]),
                "status": s["status"],
            }
            for s in shares
        ]
    }
