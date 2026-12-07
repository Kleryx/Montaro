"""Tells users who saved a trail about new official alerts on it.

Every run picks the `warning` and `critical` alerts created or updated since the previous run and
active now, finds the active trails they touch (linked, or within 200 m), and notifies each user
who saved one of those trails, once per alert. A user gets at most 5 alert notifications a day
(Romanian time); the rest of a run is folded into one summary message.
"""

import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import httpx
from pymongo.errors import DuplicateKeyError
from pyproj import Transformer
from shapely.geometry import box, mapping, shape
from shapely.ops import transform

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.alert_notifications.schema import (
    ALERT_NOTIFICATION_STATE,
    ALERT_NOTIFICATIONS,
    STATE_ID,
)
from montaro_api.modules.alerts.schema import ALERTS
from montaro_api.modules.alerts.service import NEAR_TRAIL_M, active_filter, aware, sort_alerts
from montaro_api.modules.notifications.service import notify
from montaro_api.modules.saved_trails.schema import SAVED_TRAILS

ROMANIA = ZoneInfo("Europe/Bucharest")
KIND = "alert_saved_trail"
NOTIFIED_SEVERITIES = ("critical", "warning")  # never `info`
DAILY_ALERTS = 5
# Without a previous run there is no "last check": look back one hour, not at every alert ever.
FIRST_RUN_LOOKBACK = timedelta(hours=1)
# Re-read a minute before the last check, so an alert saved while a run was reading is not
# missed; the (alert, user) claims keep the overlap from notifying twice.
OVERLAP = timedelta(minutes=1)
# About 1 km around the alert: a coarse prefilter, the exact 200 m test is in metres below.
PREFILTER_PAD_DEG = 0.01
SAVED_URL = "/saved"

SEVERITY = {
    "critical": {"ro": "Critic", "en": "Critical"},
    "warning": {"ro": "Avertizare", "en": "Warning"},
}
UNKNOWN = {"ro": "necunoscut", "en": "unknown"}
TITLE = {"ro": "{severity}: {title}", "en": "{severity}: {title}"}
TEXT = {
    "ro": "Pe traseul salvat «{name}». Sursa: {source}.",
    "en": "On your saved trail “{name}”. Source: {source}.",
}
GROUP_BODY = {
    "ro": "Deschide traseele salvate ca să vezi alertele și sursele lor.",
    "en": "Open your saved trails to see the alerts and their sources.",
}

# Stereo 70 (EPSG:3844) is metric over all of Romania.
_to_metric = Transformer.from_crs(4326, 3844, always_xy=True).transform


@dataclass(frozen=True)
class Pending:
    alert: Document
    trail: Document


# --- texts -----------------------------------------------------------------------------------


def _text(texts: Mapping[str, Any], locale: str) -> str:
    return str(texts.get(locale) or texts.get("ro") or UNKNOWN[locale])


def build_message(alert: Document, trail: Document) -> tuple[dict[str, str], dict[str, str]]:
    """Title and body in both languages. Only the official alert's own data is used; a missing
    trail name or source shows as unknown, never invented."""
    source = (alert.get("source") or {}).get("name")
    title = {
        locale: TITLE[locale].format(
            severity=SEVERITY[alert["severity"]][locale], title=_text(alert["title"], locale)
        )
        for locale in ("ro", "en")
    }
    body = {
        locale: TEXT[locale].format(
            name=trail.get("name") or UNKNOWN[locale], source=source or UNKNOWN[locale]
        )
        for locale in ("ro", "en")
    }
    return title, body


def group_title(n: int) -> dict[str, str]:
    """„Încă {n} alerte pe traseele tale salvate”, with the Romanian plural forms."""
    if n == 1:
        ro = "Încă o alertă pe traseele tale salvate"
    elif n == 0 or 1 <= n % 100 <= 19:
        ro = f"Încă {n} alerte pe traseele tale salvate"
    else:
        ro = f"Încă {n} de alerte pe traseele tale salvate"
    en = f"{n} more alert{'' if n == 1 else 's'} on your saved trails"
    return {"ro": ro, "en": en}


# --- which trails and users ------------------------------------------------------------------


async def affected_trails(db: Database, alert: Document) -> list[Document]:
    """Active trails linked to the alert or within 200 m of its geometry."""
    geometry = shape(alert["geometry"])
    west, south, east, north = geometry.bounds
    pad = PREFILTER_PAD_DEG
    near = transform(_to_metric, geometry).buffer(NEAR_TRAIL_M)
    query = {
        "status": "active",
        "$or": [
            {"_id": {"$in": alert["trail_ids"]}},
            {
                "geom": {
                    "$geoIntersects": {
                        "$geometry": mapping(box(west - pad, south - pad, east + pad, north + pad))
                    }
                }
            },
        ],
    }
    linked = set(alert["trail_ids"])
    trails = [
        t async for t in db[m.TRAILS].find(query, {"name": 1, "slug": 1, "geom": 1}).sort("_id", 1)
    ]
    return [
        t
        for t in trails
        if t["_id"] in linked or transform(_to_metric, shape(t["geom"])).intersects(near)
    ]


async def _pending_by_user(db: Database, alerts: list[Document]) -> dict[uuid.UUID, list[Pending]]:
    """For every user, the new alerts on their saved trails they were not told about yet."""
    pending: dict[uuid.UUID, list[Pending]] = {}
    for alert in alerts:
        trails = {t["_id"]: t for t in await affected_trails(db, alert)}
        if not trails:
            continue
        users: dict[uuid.UUID, Document] = {}
        saved = db[SAVED_TRAILS].find({"trail_id": {"$in": list(trails)}}).sort("saved_at", 1)
        async for row in saved:
            users.setdefault(row["user_id"], trails[row["trail_id"]])
        notified = set(
            await db[ALERT_NOTIFICATIONS].distinct(
                "user_id", {"alert_id": alert["_id"], "user_id": {"$in": list(users)}}
            )
        )
        for user_id, trail in users.items():
            if user_id not in notified:
                pending.setdefault(user_id, []).append(Pending(alert, trail))
    return pending


# --- sending ---------------------------------------------------------------------------------


def _day_start(now: datetime) -> datetime:
    return now.astimezone(ROMANIA).replace(hour=0, minute=0, second=0, microsecond=0)


async def _claim(
    db: Database, alert_id: uuid.UUID, user_id: uuid.UUID, now: datetime, *, grouped: bool
) -> uuid.UUID | None:
    """Claim (alert, user) before sending, so two overlapping runs cannot both send."""
    claim_id = uuid.uuid4()
    try:
        await db[ALERT_NOTIFICATIONS].insert_one(
            {
                "_id": claim_id,
                "alert_id": alert_id,
                "user_id": user_id,
                "notified_at": now,
                "grouped": grouped,
            }
        )
    except DuplicateKeyError:
        return None
    return claim_id


async def _release(db: Database, claim_ids: list[uuid.UUID]) -> None:
    """Nothing was sent (preference off, no channel, rate limit or delivery failure): drop the
    claims, so an update of the alert can still reach the user later."""
    await db[ALERT_NOTIFICATIONS].delete_many({"_id": {"$in": claim_ids}})


async def _notify_user(
    db: Database,
    user_id: uuid.UUID,
    items: list[Pending],
    counts: dict[str, int],
    now: datetime,
    client: httpx.AsyncClient | None,
) -> None:
    sent_today = await db[ALERT_NOTIFICATIONS].count_documents(
        {"user_id": user_id, "grouped": False, "notified_at": {"$gte": _day_start(now)}}
    )
    room = max(0, DAILY_ALERTS - sent_today)
    for item in items[:room]:
        claim = await _claim(db, item.alert["_id"], user_id, now, grouped=False)
        if claim is None:
            continue
        title, body = build_message(item.alert, item.trail)
        url = f"/trails/{item.trail['slug']}"
        result = await notify(
            db, user_id, KIND, title=title, body=body, url=url, client=client, now=now
        )
        if result.sent:
            counts["notified"] += 1
        else:
            await _release(db, [claim])
            counts["skipped"] += 1

    claims = [
        claim
        for item in items[room:]
        if (claim := await _claim(db, item.alert["_id"], user_id, now, grouped=True)) is not None
    ]
    if not claims:
        return
    result = await notify(
        db,
        user_id,
        KIND,
        title=group_title(len(claims)),
        body=GROUP_BODY,
        url=SAVED_URL,
        client=client,
        now=now,
    )
    if result.sent:
        counts["grouped"] += 1
    else:
        await _release(db, claims)
        counts["skipped"] += 1


async def notify_new_alerts(
    db: Database, *, now: datetime | None = None, client: httpx.AsyncClient | None = None
) -> dict[str, int]:
    """One run of the 5-minute job. Returns what it did, for the worker log."""
    stamp = now or m.now()
    state = await db[ALERT_NOTIFICATION_STATE].find_one({"_id": STATE_ID})
    since = aware(state["last_checked_at"]) - OVERLAP if state else stamp - FIRST_RUN_LOOKBACK
    query = {
        **active_filter(stamp),
        "severity": {"$in": list(NOTIFIED_SEVERITIES)},
        "updated_at": {"$gt": since, "$lte": stamp},
    }
    alerts = sort_alerts([a async for a in db[ALERTS].find(query)])
    counts = {"alerts": len(alerts), "notified": 0, "grouped": 0, "skipped": 0}
    for user_id, items in (await _pending_by_user(db, alerts)).items():
        await _notify_user(db, user_id, items, counts, stamp, client)
    await db[ALERT_NOTIFICATION_STATE].update_one(
        {"_id": STATE_ID}, {"$max": {"last_checked_at": stamp}}, upsert=True
    )
    return counts
