"""Personal data export: the user's reports and the reports they confirmed."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.hazards.schema import HAZARD_CONFIRMATIONS, HAZARDS


def _iso(value: Any) -> str:
    return str(value.isoformat().replace("+00:00", "Z"))


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    reports = [h async for h in db[HAZARDS].find({"author_id": user_id}).sort("created_at", 1)]
    confirmed = [
        c async for c in db[HAZARD_CONFIRMATIONS].find({"user_id": user_id}).sort("created_at", 1)
    ]
    return {
        "hazards": [
            {
                "id": str(h["_id"]),
                "type": h["type"],
                "geometry": h["geometry"],
                "observed_at": _iso(h["observed_at"]),
                "expires_at": _iso(h["expires_at"]),
                "text": h["text"],
                "status": h["status"],
            }
            for h in reports
        ],
        "hazard_confirmations": [
            {"hazard_id": str(c["hazard_id"]), "created_at": _iso(c["created_at"])}
            for c in confirmed
        ],
    }
