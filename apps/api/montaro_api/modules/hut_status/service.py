"""Reading and updating the hut status.

The status is a declaration of the keeper, so after `STALE_AFTER` it stops being shown as
current: `stale` is true and `status` and `water` are reported as `unknown`.
"""

import uuid
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.security import CurrentUser
from montaro_api.modules.hut_status.schema import HUT_PROGRAMS, HUT_STATUS, HUT_STATUS_HISTORY
from montaro_api.modules.hut_status.schemas import (
    HutOnMap,
    HutProgramIn,
    HutProgramOut,
    HutsOnMap,
    HutStatusIn,
    HutStatusOut,
)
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


MAP_LIMIT = 5000
ROMANIA = ZoneInfo("Europe/Bucharest")


def program_out(doc: Document | None) -> HutProgramOut | None:
    """The schedule (#793); `open_now` from the month in Romania, `None` when unknown."""
    if doc is None:
        return None
    state = doc["state"]
    month = now().astimezone(ROMANIA).month
    open_now: bool | None = None
    if state == "all_year":
        open_now = True
    elif state == "closed":
        open_now = False
    elif state == "seasonal" and doc.get("months"):
        open_now = month in doc["months"]
    checked_at = doc["checked_at"]
    if checked_at.tzinfo is None:
        checked_at = checked_at.replace(tzinfo=UTC)
    return HutProgramOut(
        state=state,
        months=doc.get("months"),
        phones=doc.get("phones") or [],
        website=doc.get("website"),
        note_ro=doc.get("note_ro"),
        note_en=doc.get("note_en"),
        prices_ro=doc.get("prices_ro"),
        prices_en=doc.get("prices_en"),
        sources=doc.get("sources") or [],
        source_date=doc.get("source_date"),
        origin=doc["origin"],
        checked_at=checked_at,
        open_now=open_now,
    )


async def map_huts(db: Database, bbox: tuple[float, float, float, float] | None) -> HutsOnMap:
    """Every active hut and refuge (optionally inside `bbox`) with its status; `unknown` when stale."""
    query: dict[str, Any] = {"status": "active", "category": {"$in": list(HUT_CATEGORIES)}}
    if bbox is not None:
        west, south, east, north = bbox
        query["geom"] = {"$geoWithin": {"$box": [[west, south], [east, north]]}}
    pois = (
        await db[m.POIS]
        .find(query, {"geom": 1, "category": 1, "name": 1, "tags": 1})
        .to_list(MAP_LIMIT)
    )
    statuses = {
        doc["_id"]: doc
        async for doc in db[HUT_STATUS].find({"_id": {"$in": [poi["_id"] for poi in pois]}})
    }
    programs = {
        doc["_id"]: doc
        async for doc in db[HUT_PROGRAMS].find({"_id": {"$in": [poi["_id"] for poi in pois]}})
    }
    items = []
    for poi in pois:
        lon, lat = poi["geom"]["coordinates"][:2]
        out = to_out(statuses.get(poi["_id"]), "ro")
        program = program_out(programs.get(poi["_id"]))
        status, status_from = out.status, ("keeper" if out.status != "unknown" else None)
        if status_from is None and program is not None and program.open_now is not None:
            status, status_from = ("open" if program.open_now else "closed"), "program"
        items.append(
            HutOnMap(
                poi_id=str(poi["_id"]),
                category=poi["category"],
                name=poi.get("name") or (poi.get("tags") or {}).get("name"),
                lon=lon,
                lat=lat,
                status=status,
                status_from=status_from,
                updated_at=out.updated_at,
                stale=out.stale,
                program=program,
            )
        )
    return HutsOnMap(items=items)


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


async def read_program(db: Database, raw_id: str) -> HutProgramOut | None:
    poi = await get_active_poi(db, raw_id)
    return program_out(await db[HUT_PROGRAMS].find_one({"_id": poi["_id"]}))


async def update_program(
    db: Database, user: CurrentUser, raw_id: str, payload: HutProgramIn, ip: str | None
) -> HutProgramOut:
    """The keeper (or an admin) sets the schedule; it replaces the one from public sources."""
    try:
        poi_id = uuid.UUID(raw_id)
    except ValueError as exc:
        raise AppError("not_found", 404, "Place not found.") from exc
    if not await can_update(db, user.id, poi_id):
        raise AppError("forbidden", 403, "You do not have permission for this action.")
    poi = await get_hut_poi(db, raw_id)
    if payload.state == "seasonal" and not payload.months:
        raise AppError("months_required", 422, "A seasonal schedule needs its months.")
    before = await db[HUT_PROGRAMS].find_one({"_id": poi["_id"]})
    values = {
        "state": payload.state,
        "months": sorted(set(payload.months)) if payload.state == "seasonal" else None,
        "phones": [p.strip() for p in payload.phones if p.strip()],
        "website": (payload.website or "").strip() or None,
        "note_ro": (payload.note_ro or "").strip() or None,
        "note_en": (payload.note_en or "").strip() or None,
        "prices_ro": (payload.prices_ro or "").strip() or None,
        "prices_en": (payload.prices_en or "").strip() or None,
        "sources": [],
        "source_date": None,
        "origin": "keeper",
        "checked_at": now(),
        "updated_by": user.id,
    }
    doc = await db[HUT_PROGRAMS].find_one_and_update(
        {"_id": poi["_id"]}, {"$set": values}, upsert=True, return_document=True
    )
    audit_keys = (
        "state", "months", "phones", "website", "note_ro", "note_en", "prices_ro", "prices_en",
    )  # fmt: skip
    await record_audit(
        db, user.id, "hut_program.update", "poi", str(poi["_id"]),
        {k: before.get(k) for k in audit_keys} if before else None,
        {k: doc.get(k) for k in audit_keys}, ip,
    )  # fmt: skip
    program = program_out(doc)
    assert program is not None
    return program
