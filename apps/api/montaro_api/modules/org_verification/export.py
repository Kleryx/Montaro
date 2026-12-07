"""Personal data export: the user's organization verification requests."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.org_verification.schema import ORG_REQUESTS


def _iso(value: Any) -> str | None:
    return None if value is None else str(value.isoformat().replace("+00:00", "Z"))


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    rows = [r async for r in db[ORG_REQUESTS].find({"user_id": user_id}).sort("created_at", 1)]
    return {
        "organization_requests": [
            {
                "id": str(r["_id"]),
                "org_type": r["org_type"],
                "org_name": r["org_name"],
                "scope_type": r["scope_type"],
                "scope_id": str(r["scope_id"]) if r["scope_id"] else None,
                "proof_url": r["proof_url"],
                "message": r["message"],
                "status": r["status"],
                "decided_at": _iso(r["decided_at"]),
                "note": r["note"],
                "created_at": _iso(r["created_at"]),
            }
            for r in rows
        ]
    }
