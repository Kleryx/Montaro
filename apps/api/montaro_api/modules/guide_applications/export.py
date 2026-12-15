"""Personal data export: the user's guide applications (never the file itself)."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.guide_applications.schema import GUIDE_APPLICATIONS


def _iso(value: Any) -> str | None:
    return None if value is None else str(value.isoformat().replace("+00:00", "Z"))


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    rows = [r async for r in db[GUIDE_APPLICATIONS].find({"user_id": user_id}).sort("created_at", 1)]
    return {
        "guide_applications": [
            {
                "id": str(r["_id"]),
                "display_name": r["display_name"],
                "bio": r["bio"],
                "languages": r["languages"],
                "area_ids": [str(i) for i in r["area_ids"]],
                "years_experience": r["years_experience"],
                "certification_label": r["certification_label"],
                "contact_url": r["contact_url"],
                "contact_public": r["contact_public"],
                "published": r["published"],
                "status": r["status"],
                "attestation_stored": r["attestation"] is not None,
                "verified_at": _iso(r["verified_at"]),
                "decided_at": _iso(r["decided_at"]),
                "note": r["note"],
                "created_at": _iso(r["created_at"]),
            }
            for r in rows
        ]
    }
