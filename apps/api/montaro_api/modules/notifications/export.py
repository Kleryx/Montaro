"""Personal data export: devices (without tokens), preferences, the inbox and the send log."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.notifications.schema import DEVICES, INBOX, NOTIFICATION_LOG, NOTIFICATION_PREFS


def _iso(value: Any) -> str | None:
    return value.isoformat().replace("+00:00", "Z") if value else None


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    devices = [d async for d in db[DEVICES].find({"user_id": user_id}).sort("created_at", 1)]
    prefs = await db[NOTIFICATION_PREFS].find_one({"_id": user_id})
    log = [r async for r in db[NOTIFICATION_LOG].find({"user_id": user_id}).sort("sent_at", 1)]
    inbox = [r async for r in db[INBOX].find({"user_id": user_id}).sort("created_at", 1)]
    return {
        "devices": [
            {
                "platform": d["platform"],
                "locale": d["locale"],
                "created_at": _iso(d["created_at"]),
                "last_seen_at": _iso(d["last_seen_at"]),
            }
            for d in devices
        ],
        "notification_preferences": prefs["prefs"] if prefs else None,
        "inbox": [
            {
                "kind": r["kind"],
                "category": r["category"],
                "title": r["title"],
                "body": r["body"],
                "url": r["url"],
                "created_at": _iso(r["created_at"]),
                "read_at": _iso(r.get("read_at")),
            }
            for r in inbox
        ],
        "notification_log": [
            {
                "kind": r["kind"],
                "channel": r["channel"],
                "sent_at": _iso(r["sent_at"]),
                "status": r["status"],
            }
            for r in log
        ],
    }
