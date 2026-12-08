"""Daily e-mail about inventory items that expire within 30 days or have expired (issue #205).

Each (item, threshold, expiry date) is e-mailed once: `30d` when the item expires within 30 days,
`expired` once the date has passed. A user gets at most one e-mail a day, with all due items.
The notification is recorded only after the e-mail went out, so a failed send is retried the
next day and nothing is reported as sent when it was not.
"""

import uuid
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.mail import render_email, send_email
from montaro_api.modules.gear.schema import GEAR_EXPIRY_NOTIFICATIONS, GEAR_INVENTORY

MODULE = "gear"
ROMANIA = ZoneInfo("Europe/Bucharest")
WINDOW_DAYS = 30
SUBJECT = {
    "ro": "Echipament care expiră în inventarul tău",
    "en": "Gear in your inventory is expiring",
}


def threshold_of(expires_on: date, today: date) -> str | None:
    """`expired` after the date, `30d` from 30 days before it up to the day itself, else None."""
    if expires_on < today:
        return "expired"
    if expires_on <= today + timedelta(days=WINDOW_DAYS):
        return "30d"
    return None


def _locale(user: Document) -> str:
    return str(user.get("locale")) if user.get("locale") in ("ro", "en") else "ro"


def fmt_date(value: date, locale: str) -> str:
    return value.strftime("%d.%m.%Y") if locale == "ro" else value.isoformat()


async def _due_items(db: Database, today: date) -> dict[uuid.UUID, list[tuple[Document, str]]]:
    """Items whose current threshold was not yet notified for their expiry date, by user."""
    limit = (today + timedelta(days=WINDOW_DAYS)).isoformat()
    due: dict[uuid.UUID, list[tuple[Document, str]]] = defaultdict(list)
    cursor = db[GEAR_INVENTORY].find({"expires_on": {"$ne": None, "$lte": limit}})
    async for item in cursor.sort([("user_id", 1), ("expires_on", 1), ("_id", 1)]):
        threshold = threshold_of(date.fromisoformat(item["expires_on"]), today)
        if threshold is None:
            continue
        seen = await db[GEAR_EXPIRY_NOTIFICATIONS].find_one(
            {"item_id": item["_id"], "threshold": threshold, "expires_on": item["expires_on"]},
            {"_id": 1},
        )
        if seen is None:
            due[item["user_id"]].append((item, threshold))
    return due


async def _mailed_today(db: Database, user_id: uuid.UUID, start_of_day: datetime) -> bool:
    found = await db[GEAR_EXPIRY_NOTIFICATIONS].find_one(
        {"user_id": user_id, "notified_at": {"$gte": start_of_day}}, {"_id": 1}
    )
    return found is not None


def build_context(items: list[tuple[Document, str]], locale: str) -> dict[str, Any]:
    return {
        "items": [
            {
                "name": item["name"],
                "date": fmt_date(date.fromisoformat(item["expires_on"]), locale),
                "expired": threshold == "expired",
            }
            for item, threshold in items
        ],
        "app_url": f"{get_settings().web_url.rstrip('/')}{'' if locale == 'ro' else '/en'}/gear",
    }


async def notify_expiring_gear(db: Database, *, now: datetime | None = None) -> dict[str, int]:
    stamp = now or m.now()
    local = stamp.astimezone(ROMANIA)
    today = local.date()
    start_of_day = datetime.combine(today, time.min, ROMANIA)
    counts = {"users": 0, "emails": 0, "items": 0, "skipped": 0, "failed": 0}
    for user_id, items in (await _due_items(db, today)).items():
        counts["users"] += 1
        user = await db[m.USERS].find_one(
            {"_id": user_id, "deleted_at": None}, {"email": 1, "locale": 1}
        )
        if not user or not user.get("email") or await _mailed_today(db, user_id, start_of_day):
            counts["skipped"] += 1
            continue
        locale = _locale(user)
        html, text = render_email(MODULE, "expiry", locale, build_context(items, locale))
        try:
            await send_email(user["email"], SUBJECT[locale], html, text)
        except AppError:
            counts["failed"] += 1
            continue
        for item, threshold in items:
            try:
                await db[GEAR_EXPIRY_NOTIFICATIONS].insert_one(
                    {
                        "_id": uuid.uuid4(),
                        "user_id": user_id,
                        "item_id": item["_id"],
                        "threshold": threshold,
                        "expires_on": item["expires_on"],
                        "notified_at": stamp,
                    }
                )
            except DuplicateKeyError:
                continue
        counts["emails"] += 1
        counts["items"] += len(items)
    return counts
