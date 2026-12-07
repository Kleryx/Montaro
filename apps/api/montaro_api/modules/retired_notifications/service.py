"""Tells users who saved a trail that it disappeared from OpenStreetMap.

A trail retired in the last 7 days notifies each user who saved it once. The saved trail itself
stays in the user's list.
"""

import uuid
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.notifications.service import notify
from montaro_api.modules.retired_notifications.schema import RETIRED_NOTIFICATIONS
from montaro_api.modules.saved_trails.schema import SAVED_TRAILS

ROMANIA = ZoneInfo("Europe/Bucharest")
WINDOW = timedelta(days=7)
KIND = "trail_retired"
TITLE = {"ro": "Un traseu salvat a fost retras", "en": "A saved trail was retired"}
UNKNOWN = {"ro": "necunoscut", "en": "unknown"}
TEXT = {
    "ro": "«{name}» nu mai apare în OpenStreetMap din {date}. Verifică situația înainte să pleci.",
    "en": "“{name}” has not been in OpenStreetMap since {date}. Check before you set out.",
}


def _date(value: datetime, locale: str) -> str:
    local = value.astimezone(ROMANIA)
    return local.strftime("%d.%m.%Y") if locale == "ro" else local.strftime("%Y-%m-%d")


def build_body(trail: Document) -> dict[str, str]:
    """The message in both languages; a missing name or date shows as unknown, never invented."""
    retired_at = trail["retired_at"]
    return {
        locale: TEXT[locale].format(
            name=trail.get("name") or UNKNOWN[locale],
            date=_date(retired_at, locale) if retired_at else UNKNOWN[locale],
        )
        for locale in ("ro", "en")
    }


async def notify_retired_trails(db: Database, *, now: datetime | None = None) -> dict[str, int]:
    """One notification per (trail retired in the last 7 days, user who saved it), once."""
    stamp = now or m.now()
    counts = {"trails": 0, "notified": 0, "skipped": 0}
    trails = db[m.TRAILS].find(
        {"status": "retired", "retired_at": {"$gte": stamp - WINDOW, "$lte": stamp}}
    )
    async for trail in trails:
        counts["trails"] += 1
        body = build_body(trail)
        url = f"/trails/{trail['slug']}"
        async for saved in db[SAVED_TRAILS].find({"trail_id": trail["_id"]}):
            user_id = saved["user_id"]
            claim: dict[str, Any] = {
                "_id": uuid.uuid4(),
                "trail_id": trail["_id"],
                "user_id": user_id,
                "notified_at": stamp,
            }
            # Claim first, so two overlapping runs cannot both send.
            try:
                await db[RETIRED_NOTIFICATIONS].insert_one(claim)
            except DuplicateKeyError:
                continue
            result = await notify(db, user_id, KIND, title=TITLE, body=body, url=url, now=stamp)
            if result.sent:
                counts["notified"] += 1
            else:
                # Preference off, no channel, rate limit or delivery failure: release the
                # claim so a later run (still inside the 7 days) can try again.
                await db[RETIRED_NOTIFICATIONS].delete_one({"_id": claim["_id"]})
                counts["skipped"] += 1
    return counts
