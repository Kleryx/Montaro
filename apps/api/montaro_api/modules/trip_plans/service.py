"""Trip plans: a planned return time and a trusted contact who is told when it passes.

The plan stays `pending_contact_confirmation` until the contact accepts. Montaro never contacts
112, Salvamont or any authority: the overdue e-mail only gives the contact the information and
the numbers to call themselves.
"""

import base64
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from pymongo import ReturnDocument

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.mail import render_email, send_email
from montaro_api.modules.live_share.schema import LIVE_SHARES
from montaro_api.modules.live_share.service import effective_status
from montaro_api.modules.live_share.service import token_hash as live_token_hash
from montaro_api.modules.plans.schema import PLANS
from montaro_api.modules.trip_plans.ics import build_ics
from montaro_api.modules.trip_plans.schema import TRIP_PLANS
from montaro_api.modules.trip_plans.schemas import ExtendIn, TripPlanCreate, aware

MAX_TRIP = timedelta(days=7)
GRACE = timedelta(minutes=60)  # wait after `expected_return_at` before telling the contact
TOKEN_VALIDITY = timedelta(hours=24)  # public tokens live until expected_return_at + 24 h
REMINDER_BEFORE = timedelta(minutes=15)
ROMANIA = ZoneInfo("Europe/Bucharest")
MODULE = "trip_plans"

# Mirrors `packages/safety-data/src/contacts.ts` (a test compares them).
EMERGENCY_CONTACTS = [
    {"id": "112", "phone": "112", "tel": "tel:112"},
    {"id": "salvamont", "phone": "0725 826 668", "tel": "tel:+40725826668"},
]
CONTACT_LABELS = {
    "ro": {"112": "Număr unic de urgență 112", "salvamont": "Dispeceratul Național Salvamont"},
    "en": {"112": "Single emergency number 112", "salvamont": "National Mountain Rescue dispatch"},
}
UNKNOWN = {"ro": "necunoscut", "en": "unknown"}

OPEN_STATUSES = ("pending_contact_confirmation", "active")
CHECK_IN_FROM = ("pending_contact_confirmation", "active", "overdue_notified")
CANCEL_FROM = ("pending_contact_confirmation", "active", "contact_declined")


def new_token() -> str:
    return base64.urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b"=").decode()


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def _web(path: str) -> str:
    return f"{get_settings().web_url.rstrip('/')}{path}"


def _locale(user: Document) -> str:
    return str(user["locale"]) if user["locale"] in ("ro", "en") else "ro"


def fmt_time(value: datetime, locale: str) -> str:
    local = value.astimezone(ROMANIA)
    if locale == "en":
        return f"{local:%d %b %Y, %H:%M} (Romania time)"
    return f"{local:%d.%m.%Y, %H:%M} (ora României)"


# --- validation and lookups -------------------------------------------------------------------


def check_times(start_at: datetime, expected_return_at: datetime, now: datetime) -> None:
    if expected_return_at <= start_at:
        raise AppError("invalid_return_time", 422, "expected_return_at must be after start_at.")
    if expected_return_at > start_at + MAX_TRIP:
        raise AppError(
            "invalid_return_time", 422, "expected_return_at is at most 7 days after start_at."
        )
    if expected_return_at <= now:
        raise AppError("invalid_return_time", 422, "expected_return_at must be in the future.")


async def own_plan(db: Database, user_id: uuid.UUID, trip_id: uuid.UUID) -> Document:
    plan = await db[TRIP_PLANS].find_one({"_id": trip_id, "user_id": user_id})
    if plan is None:
        raise AppError("not_found", 404, "Trip plan not found.")
    return plan


async def _target(db: Database, trip: Document) -> dict[str, str | None]:
    """Name and public link of the trail or saved plan. Saved plans can be private, so they have
    no link."""
    if trip["trail_id"] is not None:
        trail = await db[m.TRAILS].find_one({"_id": trip["trail_id"]})
        if trail is not None:
            return {"name": trail.get("name"), "url": _web(f"/trails/{trail['slug']}")}
        return {"name": None, "url": None}
    plan = await db[PLANS].find_one({"_id": trip["plan_id"]}, {"name": 1})
    return {"name": plan["name"] if plan else None, "url": None}


async def calendar_file(db: Database, user_id: uuid.UUID, trip_id: uuid.UUID) -> bytes:
    """The .ics file of an active plan of the user; someone else's plan is a 404."""
    trip = await own_plan(db, user_id, trip_id)
    if trip["status"] != "active":
        raise AppError("trip_plan_not_active", 409, "Only an active trip plan can be exported.")
    user = await db[m.USERS].find_one({"_id": user_id}, {"locale": 1})
    target = await _target(db, trip)
    return build_ics(
        trip_id=trip["_id"],
        name=target["name"],
        start_at=trip["start_at"],
        expected_return_at=trip["expected_return_at"],
        created_at=trip["created_at"],
        updated_at=trip["updated_at"],
        plan_url=_web("/safety/trip-plans"),
        locale=_locale(user) if user else "ro",
    )


# --- create ------------------------------------------------------------------------------------


async def _send_contact_request(db: Database, user: Document, trip: Document, token: str) -> None:
    locale = _locale(user)
    target = await _target(db, trip)
    context = {
        "user_name": user["display_name"],
        "contact_name": trip["contact"]["name"],
        "target_name": target["name"] or UNKNOWN[locale],
        "target_url": target["url"],
        "start": fmt_time(trip["start_at"], locale),
        "return_at": fmt_time(trip["expected_return_at"], locale),
        "notes": trip["notes"],
        "confirm_url": _web(f"/trip-plans/confirm?token={token}"),
        "decline_url": _web(f"/trip-plans/decline?token={token}"),
    }
    html, text = render_email(MODULE, "contact_request", locale, context)
    subject = {
        "ro": f"{user['display_name']} te-a ales contact de încredere pentru o tură",
        "en": f"{user['display_name']} chose you as a trusted contact for a trip",
    }[locale]
    await send_email(trip["contact"]["email"], subject, html, text)


async def create_trip_plan(db: Database, user: Document, payload: TripPlanCreate) -> Document:
    start_at = aware(payload.start_at)
    expected = aware(payload.expected_return_at)
    check_times(start_at, expected, m.now())
    if payload.trail_id is not None:
        trail = await db[m.TRAILS].find_one({"_id": payload.trail_id}, {"_id": 1})
        if trail is None:
            raise AppError("not_found", 404, "Trail not found.")
    else:
        saved = await db[PLANS].find_one({"_id": payload.plan_id, "user_id": user["_id"]})
        if saved is None:
            raise AppError("not_found", 404, "Plan not found.")
    live_token = None
    if payload.live_share_token is not None:
        share = await db[LIVE_SHARES].find_one(
            {"token_hash": live_token_hash(payload.live_share_token), "user_id": user["_id"]}
        )
        if share is None:
            raise AppError("not_found", 404, "Live share not found.")
        live_token = payload.live_share_token
    token = new_token()
    stamp = m.now()
    trip: Document = {
        "_id": uuid.uuid4(),
        "user_id": user["_id"],
        "plan_id": payload.plan_id,
        "trail_id": payload.trail_id,
        "start_at": start_at,
        "expected_return_at": expected,
        "contact": {"name": payload.contact.name, "email": str(payload.contact.email)},
        "notes": payload.notes.strip(),
        "status": "pending_contact_confirmation",
        "token_hash": token_hash(token),
        "live_share_token": live_token,
        "reminder_sent_at": None,
        "overdue_notified_at": None,
        "created_at": stamp,
        "updated_at": stamp,
    }
    await db[TRIP_PLANS].insert_one(trip)
    try:
        await _send_contact_request(db, user, trip, token)
    except AppError:
        # Never report a plan as created when the contact could not be reached.
        await db[TRIP_PLANS].delete_one({"_id": trip["_id"]})
        raise
    return trip


# --- public: the contact answers ---------------------------------------------------------------


async def _by_token(db: Database, token: str, now: datetime) -> Document:
    trip = await db[TRIP_PLANS].find_one({"token_hash": token_hash(token)})
    if trip is None:
        raise AppError("not_found", 404, "Invitation not found.")
    if now > trip["expected_return_at"] + TOKEN_VALIDITY:
        raise AppError("token_expired", 410, "This link has expired.")
    return trip


async def confirm(db: Database, token: str, now: datetime | None = None) -> str:
    stamp = now or m.now()
    trip = await _by_token(db, token, stamp)
    if trip["status"] == "active":
        return "active"
    if trip["status"] != "pending_contact_confirmation":
        raise AppError("invalid_state", 409, "This trip plan can no longer be accepted.")
    result = await db[TRIP_PLANS].update_one(
        {"_id": trip["_id"], "status": "pending_contact_confirmation"},
        {"$set": m.touch({"status": "active"})},
    )
    if result.modified_count == 0:
        raise AppError("invalid_state", 409, "This trip plan can no longer be accepted.")
    return "active"


async def decline(db: Database, token: str, now: datetime | None = None) -> str:
    stamp = now or m.now()
    trip = await _by_token(db, token, stamp)
    if trip["status"] == "contact_declined":
        return "contact_declined"
    if trip["status"] not in OPEN_STATUSES:
        raise AppError("invalid_state", 409, "This trip plan can no longer be declined.")
    result = await db[TRIP_PLANS].update_one(
        {"_id": trip["_id"], "status": {"$in": list(OPEN_STATUSES)}},
        {"$set": m.touch({"status": "contact_declined"})},
    )
    if result.modified_count == 0:
        raise AppError("invalid_state", 409, "This trip plan can no longer be declined.")
    user = await db[m.USERS].find_one({"_id": trip["user_id"]})
    if user is not None and not user.get("deleted_at"):
        await _send_declined(db, user, trip)
    return "contact_declined"


async def _send_declined(db: Database, user: Document, trip: Document) -> None:
    locale = _locale(user)
    target = await _target(db, trip)
    context = {
        "user_name": user["display_name"],
        "contact_name": trip["contact"]["name"],
        "contact_email": trip["contact"]["email"],
        "target_name": target["name"] or UNKNOWN[locale],
        "app_url": _web("/trip-plans"),
    }
    html, text = render_email(MODULE, "contact_declined", locale, context)
    subject = {
        "ro": "Contactul tău de încredere a refuzat — planul de tură nu este activ",
        "en": "Your trusted contact declined — the trip plan is not active",
    }[locale]
    await send_email(user["email"], subject, html, text)


# --- the user's actions ------------------------------------------------------------------------


async def list_mine(db: Database, user_id: uuid.UUID) -> list[Document]:
    cursor = db[TRIP_PLANS].find({"user_id": user_id}).sort([("created_at", -1), ("_id", 1)])
    return [t async for t in cursor]


async def _transition(
    db: Database, user_id: uuid.UUID, trip_id: uuid.UUID, allowed: tuple[str, ...], status: str
) -> Document:
    trip = await own_plan(db, user_id, trip_id)
    if trip["status"] == status:
        return trip
    result = await db[TRIP_PLANS].update_one(
        {"_id": trip_id, "status": {"$in": list(allowed)}},
        {"$set": m.touch({"status": status})},
    )
    if result.modified_count == 0:
        raise AppError(
            "invalid_state", 409, f"A trip plan that is {trip['status']} cannot become {status}."
        )
    return {**trip, "status": status}


async def check_in(db: Database, user_id: uuid.UUID, trip_id: uuid.UUID) -> Document:
    return await _transition(db, user_id, trip_id, CHECK_IN_FROM, "completed")


async def cancel(db: Database, user_id: uuid.UUID, trip_id: uuid.UUID) -> Document:
    return await _transition(db, user_id, trip_id, CANCEL_FROM, "cancelled")


async def extend(
    db: Database, user_id: uuid.UUID, trip_id: uuid.UUID, payload: ExtendIn
) -> Document:
    trip = await own_plan(db, user_id, trip_id)
    if trip["status"] not in OPEN_STATUSES:
        raise AppError(
            "invalid_state", 409, f"A trip plan that is {trip['status']} cannot be extended."
        )
    expected = aware(payload.expected_return_at)
    check_times(trip["start_at"], expected, m.now())
    if expected <= trip["expected_return_at"]:
        raise AppError(
            "invalid_return_time", 422, "The new return time must be later than the current one."
        )
    result = await db[TRIP_PLANS].update_one(
        {"_id": trip_id, "status": {"$in": list(OPEN_STATUSES)}},
        # A new time needs a new reminder.
        {"$set": m.touch({"expected_return_at": expected, "reminder_sent_at": None})},
    )
    if result.modified_count == 0:
        raise AppError("invalid_state", 409, "The trip plan changed; try again.")
    return {**trip, "expected_return_at": expected, "reminder_sent_at": None}


# --- jobs --------------------------------------------------------------------------------------


async def _live_link(db: Database, trip: Document, now: datetime) -> str | None:
    token = trip.get("live_share_token")
    if not token:
        return None
    share = await db[LIVE_SHARES].find_one({"token_hash": live_token_hash(token)})
    if share is None or effective_status(share, now) != "active":
        return None
    return _web(f"/live/{token}")


async def _send_overdue(db: Database, user: Document, trip: Document, now: datetime) -> None:
    locale = _locale(user)
    target = await _target(db, trip)
    context = {
        "user_name": user["display_name"],
        "contact_name": trip["contact"]["name"],
        "target_name": target["name"] or UNKNOWN[locale],
        "target_url": target["url"],
        "start": fmt_time(trip["start_at"], locale),
        "return_at": fmt_time(trip["expected_return_at"], locale),
        "notes": trip["notes"],
        "live_url": await _live_link(db, trip, now),
        "emergency": [
            {"label": CONTACT_LABELS[locale][c["id"]], "phone": c["phone"], "tel": c["tel"]}
            for c in EMERGENCY_CONTACTS
        ],
    }
    html, text = render_email(MODULE, "overdue", locale, context)
    subject = {
        "ro": f"{user['display_name']} nu a confirmat întoarcerea din tură",
        "en": f"{user['display_name']} has not confirmed their return from a trip",
    }[locale]
    await send_email(trip["contact"]["email"], subject, html, text)


async def notify_overdue(db: Database, now: datetime | None = None) -> dict[str, int]:
    """Tells the contact of every active plan that is 60 minutes past its return time. A plan is
    claimed (status change) before the e-mail goes out, so that it is sent exactly once; when the
    e-mail fails the claim is undone and the next run tries again."""
    stamp = now or m.now()
    sent = failed = 0
    due = {"status": "active", "expected_return_at": {"$lte": stamp - GRACE}}
    async for candidate in db[TRIP_PLANS].find(due, {"_id": 1}):
        trip = await db[TRIP_PLANS].find_one_and_update(
            {"_id": candidate["_id"], **due},
            {"$set": m.touch({"status": "overdue_notified", "overdue_notified_at": stamp})},
            return_document=ReturnDocument.BEFORE,
        )
        if trip is None:  # checked in, extended or cancelled in the meantime
            continue
        user = await db[m.USERS].find_one({"_id": trip["user_id"]})
        try:
            if user is None or user.get("deleted_at"):
                raise AppError("not_found", 404, "User not found.")
            await _send_overdue(db, user, trip, stamp)
        except AppError:
            await db[TRIP_PLANS].update_one(
                {"_id": trip["_id"], "status": "overdue_notified"},
                {"$set": m.touch({"status": "active", "overdue_notified_at": None})},
            )
            failed += 1
            continue
        sent += 1
    return {"overdue_notified": sent, "failed": failed}


async def send_reminders(db: Database, now: datetime | None = None) -> dict[str, int]:
    """15 minutes before the return time, through the notification service (push or e-mail,
    following the user's preferences)."""
    from montaro_api.modules.notifications.service import notify  # noqa: PLC0415

    stamp = now or m.now()
    sent = 0
    due = {
        "status": "active",
        "reminder_sent_at": None,
        "expected_return_at": {"$gt": stamp, "$lte": stamp + REMINDER_BEFORE},
    }
    async for candidate in db[TRIP_PLANS].find(due, {"_id": 1}):
        trip = await db[TRIP_PLANS].find_one_and_update(
            {"_id": candidate["_id"], **due},
            {"$set": {"reminder_sent_at": stamp}},
            return_document=ReturnDocument.BEFORE,
        )
        if trip is None:
            continue
        local = trip["expected_return_at"].astimezone(ROMANIA)
        clock = f"{local:%H:%M}"
        result = await notify(
            db,
            trip["user_id"],
            "trip_plan_reminder",
            title={
                "ro": "Ora de întoarcere se apropie",
                "en": "Time to confirm your return",
            },
            body={
                "ro": f"Ora estimată de întoarcere e {clock}. Confirmă întoarcerea în Montaro "
                f"sau prelungește planul; contactul tău e anunțat dacă nu confirmi.",
                "en": f"Your expected return time is {clock}. Check in on Montaro or extend "
                f"the plan; your contact is told if you do not check in.",
            },
            url="/trip-plans",
            now=stamp,
        )
        if result.ok:
            sent += 1
    return {"reminders_sent": sent}


def as_export(trip: Document) -> dict[str, Any]:
    def iso(value: datetime | None) -> str | None:
        return value.isoformat().replace("+00:00", "Z") if value else None

    return {
        "id": str(trip["_id"]),
        "plan_id": str(trip["plan_id"]) if trip["plan_id"] else None,
        "trail_id": str(trip["trail_id"]) if trip["trail_id"] else None,
        "start_at": iso(trip["start_at"]),
        "expected_return_at": iso(trip["expected_return_at"]),
        "contact": trip["contact"],
        "notes": trip["notes"],
        "status": trip["status"],
        "reminder_sent_at": iso(trip["reminder_sent_at"]),
        "overdue_notified_at": iso(trip["overdue_notified_at"]),
        "created_at": iso(trip["created_at"]),
    }
