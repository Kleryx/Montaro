"""Send an anonymous note to the official OpenStreetMap Notes API.

The note carries only the text, the position and (when given) the link of the trail's OSM
object. Never the name or the e-mail of the user. A note is public on OpenStreetMap.
"""

import re
import uuid
from datetime import datetime, timedelta
from typing import Any

import httpx
from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.http import http_client
from montaro_api.modules.osm_notes.schema import OSM_NOTES
from montaro_api.modules.osm_notes.schemas import OsmNoteIn, OsmNoteOut
from montaro_api.modules.osm_notes.settings import OsmNotesSettings, get_osm_notes_settings
from montaro_api.modules.trails.service import get_active_trail_by_slug, osm_url

DAILY_LIMIT = 3
RATE_WINDOW = timedelta(days=1)
NOTE_PREFIX = "[Montaro] "
NOTE_URL = "https://www.openstreetmap.org/note/{note_id}"

_EMAIL = re.compile(r"[^\s@<>()\[\]]+@[^\s@<>()\[\]]+\.[^\s@<>()\[\]]{2,}", re.IGNORECASE)
# A run of digits joined by spaces, dots, dashes, slashes or parentheses, optionally with a
# leading `+`: a phone number. Restrictive on purpose: 8 digits are enough.
_PHONE = re.compile(r"(?<!\w)\+?\d(?:[\s().\-/]*\d){7,}")


def contains_personal_data(text: str) -> bool:
    """An e-mail address or a phone number in the text."""
    return bool(_EMAIL.search(text) or _PHONE.search(text))


def require_enabled() -> OsmNotesSettings:
    settings = get_osm_notes_settings()
    if not settings.enabled:
        raise AppError("provider_not_configured", 503, "OpenStreetMap notes are turned off.")
    return settings


async def require_verified(db: Database, user_id: uuid.UUID) -> Document:
    user = await db[m.USERS].find_one({"_id": user_id})
    if user is None:
        raise AppError("unauthorized", 401, "Authentication required.")
    if user.get("email_verified_at") is None:
        raise AppError("email_not_verified", 403, "Verify your email address first.")
    return user


def build_text(text: str, trail: Document | None) -> str:
    body = f"{NOTE_PREFIX}{text}"
    if trail is not None and trail.get("osm_id") is not None:
        body += f"\n\n{osm_url(trail)}"
    return body


async def _reserve(db: Database, user_id: uuid.UUID, now: datetime) -> uuid.UUID:
    """Takes one of the user's three slots of the last 24 hours, or `429 rate_limited`."""
    window = {"user_id": user_id, "created_at": {"$gt": now - RATE_WINDOW}}
    if await db[OSM_NOTES].count_documents(window) >= DAILY_LIMIT:
        oldest = await db[OSM_NOTES].find_one(window, sort=[("created_at", 1)])
        created = oldest["created_at"] if oldest else now
        retry = max(1, int((created + RATE_WINDOW - now).total_seconds()))
        raise AppError(
            "rate_limited", 429, "At most 3 OpenStreetMap notes per day.",
            {"retry_after_s": retry}, headers={"Retry-After": str(retry)},
        )  # fmt: skip
    slot = uuid.uuid4()
    await db[OSM_NOTES].insert_one(
        {"_id": slot, "user_id": user_id, "note_id": None, "created_at": now}
    )
    return slot


def _unavailable(reason: str) -> AppError:
    return AppError(
        "provider_unavailable", 502, "OpenStreetMap did not accept the note.", {"reason": reason}
    )


def parse_note_id(content: bytes) -> int:
    """The id in the XML answer of `POST /api/0.6/notes`: `<osm><note><id>123</id>...`."""
    try:
        root = ElementTree.fromstring(content)
    except (ElementTree.ParseError, DefusedXmlException) as exc:
        raise _unavailable("invalid_response") from exc
    found = root.find("./note/id")
    text = found.text.strip() if found is not None and found.text else ""
    if not text.isdigit():
        raise _unavailable("invalid_response")
    return int(text)


async def _post_note(settings: OsmNotesSettings, payload: OsmNoteIn, text: str) -> int:
    data: dict[str, Any] = {"lat": f"{payload.lat:.7f}", "lon": f"{payload.lon:.7f}", "text": text}
    try:
        async with http_client() as client:
            response = await client.post(f"{settings.api_url.rstrip('/')}/api/0.6/notes", data=data)
    except httpx.HTTPError as exc:
        raise _unavailable("network_error") from exc
    if response.status_code != 200:
        raise _unavailable(f"http_{response.status_code}")
    return parse_note_id(response.content)


async def create_note(db: Database, user_id: uuid.UUID, payload: OsmNoteIn) -> OsmNoteOut:
    settings = require_enabled()
    await require_verified(db, user_id)
    if contains_personal_data(payload.text):
        raise AppError(
            "personal_data_not_allowed", 422,
            "The note must not contain e-mail addresses or phone numbers.",
            {"fields": [{"field": "text", "issue": "personal_data_not_allowed"}]},
        )  # fmt: skip
    trail = await get_active_trail_by_slug(db, payload.trail_slug) if payload.trail_slug else None
    slot = await _reserve(db, user_id, m.now())
    try:
        note_id = await _post_note(settings, payload, build_text(payload.text, trail))
    except BaseException:
        await db[OSM_NOTES].delete_one({"_id": slot})
        raise
    await db[OSM_NOTES].update_one({"_id": slot}, {"$set": {"note_id": note_id}})
    return OsmNoteOut(note_id=note_id, url=NOTE_URL.format(note_id=note_id))
