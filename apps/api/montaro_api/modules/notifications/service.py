"""Devices, preferences and the internal `notify` service (Expo push and e-mail)."""

import uuid
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import httpx

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.mail import render_email, send_email
from montaro_api.modules.notifications.schema import (
    DEVICES,
    INBOX,
    NOTIFICATION_LOG,
    NOTIFICATION_PREFS,
)
from montaro_api.modules.notifications.schemas import DeviceIn, Preferences, PreferencesPatch
from montaro_api.modules.notifications.settings import get_notification_settings

ROMANIA = ZoneInfo("Europe/Bucharest")
EXPO_BATCH = 100
RECEIPT_BATCH = 300
RECEIPT_DELAY = timedelta(minutes=15)
RECEIPT_TTL = timedelta(hours=24)
BUTTON = {"ro": "Deschide în Muntaro", "en": "Open in Muntaro"}

# kind -> preference; `trip_plan_*` and `community_*` match by prefix.
KIND_PREFERENCES = {
    "alert_saved_trail": "alerts_saved_trails",
    "trail_retired": "alerts_saved_trails",
    "achievement": "achievements",
}
KIND_PREFIXES = {"trip_plan_": "trip_plan", "community_": "community_replies"}


def preference_for(kind: str) -> str:
    if kind in KIND_PREFERENCES:
        return KIND_PREFERENCES[kind]
    for prefix, preference in KIND_PREFIXES.items():
        if kind.startswith(prefix):
            return preference
    raise ValueError(f"Unknown notification kind: {kind}")


def category_for(kind: str) -> str:
    """The group a notification belongs to in the inbox. Messages have their own group, even
    though they follow the `community_replies` preference."""
    if kind == "achievement":
        return "achievements"
    if kind == "community_message":
        return "messages"
    if kind.startswith("community_"):
        return "community"
    if kind in ("alert_saved_trail", "trail_retired"):
        return "alerts"
    if kind.startswith("trip_plan_"):
        return "plans"
    return "system"


async def _write_inbox(
    db: Database,
    user_id: uuid.UUID,
    notification_id: uuid.UUID,
    kind: str,
    title: Mapping[str, str],
    body: Mapping[str, str],
    url: str,
    group_key: str | None,
    now: datetime,
) -> None:
    """One row in the in-site inbox. With a `group_key`, a new notification of the same group
    refreshes the unread row (and counts it) instead of adding another one."""
    fields: Document = {
        "notification_id": notification_id,
        "title": dict(title),
        "body": dict(body),
        "url": url,
        "created_at": now,
    }
    if group_key is None:
        await db[INBOX].insert_one(
            {"_id": uuid.uuid4(), "user_id": user_id, "kind": kind,
             "category": category_for(kind), "count": 1, "read_at": None, **fields}
        )  # fmt: skip
        return
    await db[INBOX].update_one(
        {"user_id": user_id, "group_key": group_key, "read_at": None},
        {
            "$set": fields,
            "$inc": {"count": 1},
            "$setOnInsert": {"_id": uuid.uuid4(), "kind": kind, "category": category_for(kind)},
        },
        upsert=True,
    )


# --- devices ---------------------------------------------------------------------------------


async def register_device(db: Database, user_id: uuid.UUID, payload: DeviceIn) -> None:
    """Idempotent. A token belongs to one device, so it moves to the user who registers it."""
    stamp = m.now()
    await db[DEVICES].update_one(
        {"expo_push_token": payload.expo_push_token},
        {
            "$set": {
                "user_id": user_id,
                "platform": payload.platform,
                "locale": payload.locale,
                "last_seen_at": stamp,
            },
            "$setOnInsert": {"_id": uuid.uuid4(), "created_at": stamp},
        },
        upsert=True,
    )


async def delete_device(db: Database, user_id: uuid.UUID, token: str) -> None:
    await db[DEVICES].delete_one({"user_id": user_id, "expo_push_token": token})


# --- preferences -----------------------------------------------------------------------------


async def get_preferences(db: Database, user_id: uuid.UUID) -> Preferences:
    doc = await db[NOTIFICATION_PREFS].find_one({"_id": user_id})
    return Preferences.model_validate(doc["prefs"]) if doc else Preferences()


async def update_preferences(
    db: Database, user_id: uuid.UUID, patch: PreferencesPatch
) -> Preferences:
    current = (await get_preferences(db, user_id)).model_dump()
    changes = patch.model_dump(exclude_none=True)
    channels = {**current["channels"], **changes.pop("channels", {})}
    merged = Preferences.model_validate({**current, **changes, "channels": channels})
    await db[NOTIFICATION_PREFS].update_one(
        {"_id": user_id}, {"$set": {"prefs": merged.model_dump()}}, upsert=True
    )
    return merged


# --- notify ----------------------------------------------------------------------------------


@dataclass
class NotifyResult:
    notification_id: uuid.UUID
    sent: list[str] = field(default_factory=list)
    failed: list[str] = field(default_factory=list)
    skipped: str | None = None  # "preference" | "rate_limited" | "no_channel" | "unknown_user"

    @property
    def ok(self) -> bool:
        """True only when something was sent and nothing failed."""
        return bool(self.sent) and not self.failed


def _pick(texts: Mapping[str, str], locale: str) -> str:
    return texts.get(locale) or texts["ro"]


def _absolute(url: str) -> str:
    if url.startswith(("https://", "http://", "montaro://")):
        return url
    return get_settings().web_url.rstrip("/") + "/" + url.lstrip("/")


def _day_start(now: datetime) -> datetime:
    local = now.astimezone(ROMANIA)
    return local.replace(hour=0, minute=0, second=0, microsecond=0)


async def _log(
    db: Database,
    user_id: uuid.UUID,
    notification_id: uuid.UUID,
    kind: str,
    channel: str,
    status: str,
    now: datetime,
    **extra: Any,
) -> None:
    row: Document = {
        "_id": uuid.uuid4(),
        "user_id": user_id,
        "notification_id": notification_id,
        "kind": kind,
        "channel": channel,
        "sent_at": now,
        "status": status,
        **extra,
    }
    await db[NOTIFICATION_LOG].insert_one(row)


def _expo_headers() -> dict[str, str]:
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    token = get_notification_settings().expo_access_token
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


async def _expo_post(client: httpx.AsyncClient, url: str, payload: Any) -> Any:
    """POST to Expo and return the `data` field; any failure raises `ExpoError`."""
    try:
        response = await client.post(url, json=payload, headers=_expo_headers())
        response.raise_for_status()
        body = response.json()
        return body["data"]
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
        raise ExpoError(f"{type(exc).__name__}: {exc}"[:200]) from exc


class ExpoError(Exception):
    pass


async def _send_push(
    db: Database,
    client: httpx.AsyncClient,
    user_id: uuid.UUID,
    notification_id: uuid.UUID,
    kind: str,
    devices: list[Document],
    title: Mapping[str, str],
    body: Mapping[str, str],
    url: str,
    now: datetime,
) -> tuple[int, int]:
    settings = get_notification_settings()
    sent = failed = 0
    for start in range(0, len(devices), EXPO_BATCH):
        batch = devices[start : start + EXPO_BATCH]
        messages = [
            {
                "to": d["expo_push_token"],
                "title": _pick(title, d["locale"]),
                "body": _pick(body, d["locale"]),
                "data": {"url": url, "kind": kind},
            }
            for d in batch
        ]
        try:
            tickets = await _expo_post(client, settings.expo_push_url, messages)
            if not isinstance(tickets, list) or len(tickets) != len(batch):
                raise ExpoError("Unexpected number of tickets.")
        except ExpoError as exc:
            for device in batch:
                await _log(
                    db, user_id, notification_id, kind, "push", "failed", now,
                    token=device["expo_push_token"], error=str(exc),
                )  # fmt: skip
            failed += len(batch)
            continue
        for device, ticket in zip(batch, tickets, strict=True):
            token = device["expo_push_token"]
            if isinstance(ticket, dict) and ticket.get("status") == "ok":
                await _log(
                    db, user_id, notification_id, kind, "push", "sent", now,
                    token=token, ticket_id=ticket.get("id"), receipt_checked=False,
                )  # fmt: skip
                sent += 1
                continue
            error = (ticket.get("details") or {}).get("error") if isinstance(ticket, dict) else None
            if error == "DeviceNotRegistered":
                await db[DEVICES].delete_one({"expo_push_token": token})
            await _log(
                db, user_id, notification_id, kind, "push", "failed", now,
                token=token, error=str(error or "unknown")[:200],
            )  # fmt: skip
            failed += 1
    return sent, failed


async def _send_mail(
    db: Database,
    user: Document,
    notification_id: uuid.UUID,
    kind: str,
    title: Mapping[str, str],
    body: Mapping[str, str],
    url: str,
    now: datetime,
) -> bool:
    locale = user["locale"]
    context = {
        "title": _pick(title, locale),
        "body": _pick(body, locale),
        "url": url,
        "button": BUTTON[locale if locale in BUTTON else "ro"],
    }
    try:
        html, text = render_email("notifications", "notification", locale, context)
        await send_email(user["email"], context["title"], html, text)
    except AppError as exc:
        await _log(db, user["_id"], notification_id, kind, "email", "failed", now, error=exc.code)
        return False
    await _log(db, user["_id"], notification_id, kind, "email", "sent", now)
    return True


async def notify(
    db: Database,
    user_id: uuid.UUID,
    kind: str,
    *,
    title: Mapping[str, str],
    body: Mapping[str, str],
    url: str,
    client: httpx.AsyncClient | None = None,
    now: datetime | None = None,
    group_key: str | None = None,
) -> NotifyResult:
    """Send a notification on the channels the user allows (in-site inbox, push, e-mail). Never raises for delivery problems:
    failures are logged and returned in the result, so a failure is never reported as success."""
    preference = preference_for(kind)
    stamp = now or m.now()
    result = NotifyResult(notification_id=uuid.uuid4())
    user = await db[m.USERS].find_one({"_id": user_id})
    if user is None or user.get("deleted_at"):
        result.skipped = "unknown_user"
        return result
    prefs = await get_preferences(db, user_id)
    if not getattr(prefs, preference):
        result.skipped = "preference"
        return result
    devices = (
        [d async for d in db[DEVICES].find({"user_id": user_id})] if prefs.channels.push else []
    )
    if prefs.channels.in_app:  # not counted in the daily limit, which is for push and e-mail
        try:
            await _write_inbox(
                db, user_id, result.notification_id, kind, title, body, url, group_key, stamp
            )
            result.sent.append("in_app")
        except Exception:  # noqa: BLE001 - reported in the result, never raised
            result.failed.append("in_app")
    channels = (["push"] if devices else []) + (["email"] if prefs.channels.email else [])
    if not channels:
        if not result.sent and not result.failed:
            result.skipped = "no_channel"
        return result

    limit = get_notification_settings().daily_limit
    today = await db[NOTIFICATION_LOG].distinct(
        "notification_id",
        {
            "user_id": user_id,
            "sent_at": {"$gte": _day_start(stamp)},
            "status": {"$ne": "rate_limited"},
        },
    )
    if len(today) >= limit:
        for channel in channels:
            await _log(db, user_id, result.notification_id, kind, channel, "rate_limited", stamp)
        result.skipped = "rate_limited"
        return result

    link = _absolute(url)
    if devices:
        owned = client is None
        http = client or httpx.AsyncClient(timeout=10)
        try:
            sent, failed = await _send_push(
                db, http, user_id, result.notification_id, kind, devices, title, body, link, stamp
            )
        finally:
            if owned:
                await http.aclose()
        if sent:
            result.sent.append("push")
        if failed:
            result.failed.append("push")
    if prefs.channels.email:
        delivered = await _send_mail(
            db, user, result.notification_id, kind, title, body, link, stamp
        )
        (result.sent if delivered else result.failed).append("email")
    return result


# --- receipts --------------------------------------------------------------------------------


async def check_receipts(
    db: Database, *, client: httpx.AsyncClient | None = None, now: datetime | None = None
) -> dict[str, int]:
    """Read Expo receipts of tickets sent at least 15 minutes ago; remove invalid tokens."""
    stamp = now or m.now()
    settings = get_notification_settings()
    rows = [
        r
        async for r in db[NOTIFICATION_LOG]
        .find(
            {
                "channel": "push",
                "status": "sent",
                "receipt_checked": False,
                "sent_at": {"$lte": stamp - RECEIPT_DELAY},
            }
        )
        .limit(1000)
    ]
    counts = {"checked": 0, "removed": 0, "failed": 0, "errors": 0}
    owned = client is None
    http = client or httpx.AsyncClient(timeout=10)
    try:
        for start in range(0, len(rows), RECEIPT_BATCH):
            batch = rows[start : start + RECEIPT_BATCH]
            try:
                receipts = await _expo_post(
                    http, settings.expo_receipts_url, {"ids": [r["ticket_id"] for r in batch]}
                )
            except ExpoError:
                counts["errors"] += 1  # try again on the next run
                continue
            if not isinstance(receipts, dict):
                counts["errors"] += 1
                continue
            for row in batch:
                receipt = receipts.get(row["ticket_id"])
                if not isinstance(receipt, dict):
                    if stamp - row["sent_at"] > RECEIPT_TTL:  # Expo no longer keeps it
                        await db[NOTIFICATION_LOG].update_one(
                            {"_id": row["_id"]}, {"$set": {"receipt_checked": True}}
                        )
                    continue
                counts["checked"] += 1
                if receipt.get("status") == "ok":
                    await db[NOTIFICATION_LOG].update_one(
                        {"_id": row["_id"]}, {"$set": {"receipt_checked": True}}
                    )
                    continue
                error = str((receipt.get("details") or {}).get("error") or "unknown")[:200]
                if error == "DeviceNotRegistered":
                    await db[DEVICES].delete_one({"expo_push_token": row["token"]})
                    counts["removed"] += 1
                counts["failed"] += 1
                await db[NOTIFICATION_LOG].update_one(
                    {"_id": row["_id"]},
                    {"$set": {"receipt_checked": True, "status": "failed", "error": error}},
                )
    finally:
        if owned:
            await http.aclose()
    return counts
