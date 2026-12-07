"""Personal data export: the profile (without the password) and session metadata."""

import uuid
from datetime import datetime
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.auth.schema import SESSIONS

PROFILE_EXCLUDED = frozenset({"password_hash", "email_lower", "totp_secret_encrypted"})


def _plain(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat().replace("+00:00", "Z")
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, dict):
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_plain(v) for v in value]
    return value


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    user = await db[m.USERS].find_one({"_id": user_id}) or {}
    sessions = await db[SESSIONS].find({"user_id": user_id}).sort("created_at", 1).to_list(None)
    return {
        "profile": _plain({k: v for k, v in user.items() if k not in PROFILE_EXCLUDED}),
        "sessions": [
            _plain(
                {
                    "created_at": s["created_at"],
                    "last_seen_at": s["last_seen_at"],
                    "expires_at": s["expires_at"],
                    "revoked_at": s["revoked_at"],
                    "user_agent": s.get("user_agent"),
                    "ip_prefix": s.get("ip_prefix"),
                }
            )
            for s in sessions
        ],
    }
