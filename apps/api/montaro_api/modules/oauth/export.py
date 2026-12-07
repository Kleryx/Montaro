"""Personal data export: the sign-in providers linked to the account."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.oauth.schema import OAUTH_IDENTITIES


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    rows = await db[OAUTH_IDENTITIES].find({"user_id": user_id}).sort("created_at", 1).to_list(None)
    return {
        "identities": [
            {
                "provider": row["provider"],
                "subject": row["subject"],
                "email": row["email"],
                "created_at": row["created_at"].isoformat().replace("+00:00", "Z"),
            }
            for row in rows
        ]
    }
