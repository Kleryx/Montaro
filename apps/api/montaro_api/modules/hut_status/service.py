"""Reading and updating the hut status.

The status is a declaration of the keeper, so after `STALE_AFTER` it stops being shown as
current: `stale` is true and `status` and `water` are reported as `unknown`.
"""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.security import CurrentUser
from montaro_api.modules.hut_status.schema import HUT_STATUS, HUT_STATUS_HISTORY
from montaro_api.modules.hut_status.schemas import HutStatusIn, HutStatusOut
from montaro_api.modules.pois.service import get_active_poi

STALE_AFTER = timedelta(days=14)
HUT_CATEGORIES = ("alpine_hut", "wilderness_hut")


def now() -> datetime:
    return datetime.now(UTC)


def pick_note(doc: Document, locale: str) -> str | None:
    other = "en" if locale == "ro" else "ro"
    note: str | None = doc.get(f"note_{locale}") or doc.get(f"note_{other}")
    return note


def to_out(doc: Document | None, locale: str) -> HutStatusOut:
    if doc is None:
        return HutStatusOut(
            status="unknown", water="unknown", note=None, updated_at=None, stale=False
        )
    updated_at = doc["updated_at"]
    if updated_at.tzinfo is None:
        updated_at = updated_at.replace(tzinfo=UTC)
    if now() - updated_at > STALE_AFTER:
        return HutStatusOut(
            status="unknown", water="unknown", note=None, updated_at=updated_at, stale=True
        )
    return HutStatusOut(
        status=doc["status"],
        water=doc["water"],
        note=pick_note(doc, locale),
        note_ro=doc.get("note_ro"),
        note_en=doc.get("note_en"),
        updated_at=updated_at,
        stale=False,
    )


async def get_hut_poi(db: Database, raw_id: str) -> Document:
    poi = await get_active_poi(db, raw_id)
    if poi["category"] not in HUT_CATEGORIES:
        raise AppError("not_a_hut", 422, "The place is not a mountain hut.")
    return poi


async def read(db: Database, raw_id: str, locale: str) -> HutStatusOut:
    poi = await get_active_poi(db, raw_id)
    return to_out(await db[HUT_STATUS].find_one({"_id": poi["_id"]}), locale)


async def can_update(db: Database, user_id: uuid.UUID, poi_id: uuid.UUID) -> bool:
    """`admin` (global) or `hut_keeper` scoped to this POI."""
    query: dict[str, Any] = {
        "user_id": user_id,
        "$or": [
            {"role": "admin", "scope_type": None},
            {"role": "hut_keeper", "scope_type": "poi", "scope_id": poi_id},
        ],
    }
    return await db[m.USER_ROLES].find_one(query, {"_id": 1}) is not None


def _audit_form(doc: Document | None) -> dict[str, Any] | None:
    if doc is None:
        return None
    return {k: doc.get(k) for k in ("status", "water", "note_ro", "note_en")}


async def update(
    db: Database,
    user: CurrentUser,
    raw_id: str,
    payload: HutStatusIn,
    locale: str,
    ip: str | None,
) -> HutStatusOut:
    try:
        poi_id = uuid.UUID(raw_id)
    except ValueError as exc:
        raise AppError("not_found", 404, "Place not found.") from exc
    if not await can_update(db, user.id, poi_id):
        raise AppError("forbidden", 403, "You do not have permission for this action.")
    poi = await get_hut_poi(db, raw_id)
    before = await db[HUT_STATUS].find_one({"_id": poi["_id"]})
    values = {
        "status": payload.status,
        "water": payload.water,
        "note_ro": (payload.note_ro or "").strip() or None,
        "note_en": (payload.note_en or "").strip() or None,
        "updated_at": now(),
        "updated_by": user.id,
    }
    doc = await db[HUT_STATUS].find_one_and_update(
        {"_id": poi["_id"]}, {"$set": values}, upsert=True, return_document=True
    )
    await db[HUT_STATUS_HISTORY].insert_one({"_id": uuid.uuid4(), "poi_id": poi["_id"], **values})
    await record_audit(
        db, user.id, "hut_status.update", "poi", str(poi["_id"]),
        _audit_form(before), _audit_form(doc), ip,
    )  # fmt: skip
    return to_out(doc, locale)
