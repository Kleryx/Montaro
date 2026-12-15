"""Propose, verify and list mountain events.

An event is a march, a guided tour, a meetup or a trail clean-up on a date and at a place on the
map. Anybody with a verified e-mail can propose one; it stays `pending` and invisible until an
editor or admin approves it. Montaro does not publish races or contests, and an event is only what
its organizer says: the page always links to the official source and says it is not guaranteed.
The proposer is stored (daily limit, account export and delete) but never returned.
"""

import re
import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from shapely.geometry import box, mapping

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.alerts.service import Editor
from montaro_api.modules.events.schema import EVENTS, STATUSES
from montaro_api.modules.events.schemas import (
    AdminEvent,
    EventIn,
    PublicEvent,
    StatusPatch,
    SubmittedEvent,
)
from montaro_api.modules.hazards.service import parse_bbox, validate_point

ROMANIA = ZoneInfo("Europe/Bucharest")
DAILY_LIMIT = 5
RATE_WINDOW = timedelta(days=1)
MAX_AHEAD_DAYS = 730
MAX_LENGTH_DAYS = 14
LIST_LIMIT = 500

# Races and contests are not published (product rules: nothing encourages dangerous competition).
_COMPETITION = re.compile(
    r"\b(concurs\w*|competi[țt]\w*|cursa|curse|campionat\w*|race|races|racing|"
    r"contest\w*|competition\w*|championship\w*|ultramarathon|ultra-trail|maraton\w*|marathon\w*)\b",
    re.IGNORECASE,
)


def today() -> date:
    return m.now().astimezone(ROMANIA).date()


def _stored(day: date) -> datetime:
    return datetime.combine(day, time(), tzinfo=UTC)


def _field_error(field: str, issue: str, message: str) -> AppError:
    return AppError(
        "validation_error", 422, message, {"fields": [{"field": field, "issue": issue}]}
    )


async def require_verified(db: Database, user_id: uuid.UUID) -> Document:
    user = await db[m.USERS].find_one({"_id": user_id})
    if user is None:
        raise AppError("unauthorized", 401, "Authentication required.")
    if user.get("email_verified_at") is None:
        raise AppError("email_not_verified", 403, "Verify your email address first.")
    return user


def _clean_url(value: str) -> str:
    url = value.strip()
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.netloc or " " in url:
        raise _field_error("official_url", "invalid", "official_url must be an http(s) link.")
    return url


def _validate(payload: EventIn) -> Document:
    current = today()
    if payload.starts_on < current:
        raise _field_error("starts_on", "in_past", "starts_on cannot be in the past.")
    if payload.starts_on > current + timedelta(days=MAX_AHEAD_DAYS):
        raise _field_error("starts_on", "too_far", "starts_on is too far ahead.")
    if payload.ends_on is not None and (
        payload.ends_on < payload.starts_on
        or payload.ends_on > payload.starts_on + timedelta(days=MAX_LENGTH_DAYS)
    ):
        raise _field_error("ends_on", "invalid", "ends_on is not valid.")
    title = payload.title.strip()
    place = payload.place_name.strip()
    organizer = payload.organizer_name.strip()
    description = (payload.description or "").strip() or None
    for field, value in (("title", title), ("place_name", place), ("organizer_name", organizer)):
        if not value:
            raise _field_error(field, "required", f"{field} is required.")
    if _COMPETITION.search(f"{title} {description or ''}"):
        raise AppError(
            "competition_not_allowed",
            422,
            "Races and contests are not published.",
            {"fields": [{"field": "title", "issue": "competition_not_allowed"}]},
        )
    return {
        "title": title,
        "kind": payload.kind,
        "starts_on": _stored(payload.starts_on),
        "ends_on": _stored(payload.ends_on) if payload.ends_on else None,
        "place_name": place,
        "geometry": validate_point(payload.geometry),
        "organizer_name": organizer,
        "official_url": _clean_url(payload.official_url),
        "description": description,
    }


async def _check_rate(db: Database, user_id: uuid.UUID, now: datetime) -> None:
    window = {"user_id": user_id, "created_at": {"$gt": now - RATE_WINDOW}}
    if await db[EVENTS].count_documents(window) < DAILY_LIMIT:
        return
    oldest = await db[EVENTS].find_one(window, sort=[("created_at", 1)])
    created = oldest["created_at"] if oldest else now
    retry = max(1, int((created + RATE_WINDOW - now).total_seconds()))
    raise AppError(
        "rate_limited", 429, "At most 5 events per day.",
        {"retry_after_s": retry}, headers={"Retry-After": str(retry)},
    )  # fmt: skip


def _now_ms() -> datetime:
    # MongoDB stores milliseconds; truncating keeps the response equal to what is stored.
    now = m.now()
    return now.replace(microsecond=now.microsecond // 1000 * 1000)


async def create_event(db: Database, user: Document, payload: EventIn) -> Document:
    fields = _validate(payload)
    now = _now_ms()
    await _check_rate(db, user["_id"], now)
    doc: Document = {
        "_id": uuid.uuid4(),
        "user_id": user["_id"],
        **fields,
        "status": "pending",
        "note": None,
        "hidden": False,
        "created_at": now,
        "updated_at": now,
    }
    await db[EVENTS].insert_one(doc)
    return doc


# --- output ----------------------------------------------------------------------------------


def public_fields(doc: Document) -> dict[str, Any]:
    return {
        "id": doc["_id"],
        "title": doc["title"],
        "kind": doc["kind"],
        "starts_on": doc["starts_on"].date(),
        "ends_on": doc["ends_on"].date() if doc["ends_on"] else None,
        "place_name": doc["place_name"],
        "geometry": doc["geometry"],
        "organizer_name": doc["organizer_name"],
        "official_url": doc["official_url"],
        "description": doc["description"],
    }


def to_public(docs: list[Document]) -> list[PublicEvent]:
    return [PublicEvent(**public_fields(d)) for d in docs]


def to_submitted(doc: Document) -> SubmittedEvent:
    return SubmittedEvent(**public_fields(doc), status=doc["status"], created_at=doc["created_at"])


def to_admin(docs: list[Document]) -> list[AdminEvent]:
    return [
        AdminEvent(
            **public_fields(d),
            status=d["status"],
            note=d["note"],
            created_at=d["created_at"],
            updated_at=d["updated_at"],
        )
        for d in docs
    ]


# --- public list -----------------------------------------------------------------------------


async def list_public(db: Database, bbox: str | None, kind: str | None) -> list[Document]:
    """Approved, not hidden events that have not ended yet, soonest first."""
    day = _stored(today())
    query: Document = {
        "status": "approved",
        "hidden": False,
        "$or": [{"ends_on": {"$gte": day}}, {"ends_on": None, "starts_on": {"$gte": day}}],
    }
    if kind is not None:
        query["kind"] = kind
    if bbox is not None:
        west, south, east, north = parse_bbox(bbox)
        query["geometry"] = {
            "$geoIntersects": {"$geometry": mapping(box(west, south, east, north))}
        }
    return [
        d
        async for d in db[EVENTS].find(query).sort([("starts_on", 1), ("_id", 1)]).limit(LIST_LIMIT)
    ]


# --- admins ----------------------------------------------------------------------------------


def require_full_editor(editor: Editor) -> None:
    """Events are not tied to an area: park admins do not verify them."""
    if editor.area_ids is not None:
        raise AppError("forbidden", 403, "You do not have permission for this action.")


async def list_for_admin(db: Database, editor: Editor, status: str | None) -> list[Document]:
    require_full_editor(editor)
    if status is not None and status not in STATUSES:
        raise _field_error("status", "invalid", "status is not valid.")
    query: Document = {"hidden": False}
    if status is not None:
        query["status"] = status
    order = [("starts_on", 1), ("_id", 1)] if status == "approved" else [("created_at", -1)]
    return [d async for d in db[EVENTS].find(query).sort(order).limit(LIST_LIMIT)]


def audit_view(doc: Document) -> dict[str, Any]:
    return {"status": doc["status"], "note": doc["note"]}


async def update_status(
    db: Database, editor: Editor, event_id: uuid.UUID, payload: StatusPatch
) -> tuple[Document, Document]:
    """Sets the status (and, when sent, the note); returns the new and the previous document."""
    require_full_editor(editor)
    before = await db[EVENTS].find_one({"_id": event_id, "hidden": False})
    if before is None:
        raise AppError("not_found", 404, "Event not found.")
    changes: Document = {"status": payload.status}
    if "note" in payload.model_fields_set:
        changes["note"] = (payload.note or "").strip() or None
    changes["updated_at"] = _now_ms()
    await db[EVENTS].update_one({"_id": event_id}, {"$set": changes})
    return {**before, **changes}, before
