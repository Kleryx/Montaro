"""Bulletin rules: validation, activity, and which bulletins apply to a trail.

The bulletin is only relayed from the official source: nothing here computes or estimates risk.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import PageParams, encode_cursor
from montaro_api.modules.avalanche.schema import AVALANCHE_BULLETINS
from shapely.geometry import mapping, shape

from montaro_api.modules.avalanche.schemas import (
    AreaRef,
    MapArea,
    BulletinIn,
    BulletinList,
    BulletinOut,
    BulletinPatch,
    PublicBulletin,
)

_FIELDS = (
    "valid_from",
    "valid_until",
    "level_below",
    "level_above",
    "elevation_threshold_m",
    "source_name",
    "source_url",
    "published_at",
    "note_ro",
    "note_en",
    "area_ids",
)
_DATES = ("valid_from", "valid_until", "published_at")


def aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def is_active(doc: Document, now: datetime) -> bool:
    return bool(aware(doc["valid_from"]) <= now < aware(doc["valid_until"]))


def active_filter(now: datetime) -> dict[str, Any]:
    return {"valid_from": {"$lte": now}, "valid_until": {"$gt": now}}


# --- validation ------------------------------------------------------------------------------


def _clean(doc: Document) -> None:
    for field in ("source_name", "source_url", "note_ro", "note_en"):
        value = doc.get(field)
        doc[field] = value.strip() or None if isinstance(value, str) else None
    for field in _DATES:
        if doc.get(field) is not None:
            doc[field] = aware(doc[field])


def validate_fields(doc: Document) -> None:
    """Source (name and https URL) and period are mandatory; the order of checks is fixed."""
    url = doc.get("source_url") or ""
    if not doc.get("source_name") or not url.startswith("https://") or len(url) <= len("https://"):
        raise AppError(
            "source_required", 422, "The official source (name and https URL) is required."
        )
    start, end = doc.get("valid_from"), doc.get("valid_until")
    if start is None or end is None or end <= start:
        raise AppError(
            "invalid_validity", 422, "valid_from and valid_until are required and must be ordered."
        )
    if doc["published_at"] > m.now():
        raise AppError("invalid_published_at", 422, "published_at cannot be in the future.")


async def check_areas(db: Database, area_ids: list[uuid.UUID]) -> None:
    unique = set(area_ids)
    if await db[m.AREAS].count_documents({"_id": {"$in": list(unique)}}) != len(unique):
        raise AppError("unknown_area", 422, "Some referenced areas do not exist.")


def _build(payload: BulletinIn | BulletinPatch, base: Document | None) -> Document:
    doc: Document = {field: (base or {}).get(field) for field in _FIELDS}
    for field in payload.model_fields_set:
        value = getattr(payload, field)
        if value is not None or field in doc:
            doc[field] = value
    # Required fields cannot be cleared by a PATCH with null.
    for field in (
        "level_below",
        "level_above",
        "elevation_threshold_m",
        "published_at",
        "area_ids",
    ):
        if doc[field] is None:
            raise AppError("validation_error", 422, f"{field} cannot be empty.")
    _clean(doc)
    return doc


# --- output ----------------------------------------------------------------------------------


async def area_refs(db: Database, docs: list[Document]) -> dict[uuid.UUID, AreaRef]:
    ids = {area_id for doc in docs for area_id in doc["area_ids"]}
    found = db[m.AREAS].find({"_id": {"$in": list(ids)}}, {"name": 1, "kind": 1})
    return {a["_id"]: AreaRef(id=a["_id"], name=a.get("name"), kind=a["kind"]) async for a in found}


def to_out(doc: Document, areas: dict[uuid.UUID, AreaRef]) -> BulletinOut:
    return BulletinOut(
        id=doc["_id"],
        valid_from=doc["valid_from"],
        valid_until=doc["valid_until"],
        level_below=doc["level_below"],
        level_above=doc["level_above"],
        elevation_threshold_m=doc["elevation_threshold_m"],
        source_name=doc["source_name"],
        source_url=doc["source_url"],
        published_at=doc["published_at"],
        note_ro=doc.get("note_ro"),
        note_en=doc.get("note_en"),
        area_ids=doc["area_ids"],
        areas=[areas[a] for a in doc["area_ids"] if a in areas],
        active=is_active(doc, m.now()),
        created_by=doc.get("created_by"),
        updated_at=doc["updated_at"],
    )


def audit_view(doc: Document | None) -> dict[str, Any] | None:
    """The bulletin as plain JSON-like data for `audit_log` (before and after states)."""
    if doc is None:
        return None
    data: dict[str, Any] = {field: doc.get(field) for field in _FIELDS}
    for field in _DATES:
        data[field] = doc[field].isoformat()
    data["area_ids"] = [str(a) for a in doc["area_ids"]]
    return data


def public(doc: Document, locale: str) -> PublicBulletin:
    # English falls back to the Romanian note: the editors always write that one.
    note = (doc.get("note_en") or doc.get("note_ro")) if locale == "en" else doc.get("note_ro")
    return PublicBulletin(
        level_below=doc["level_below"],
        level_above=doc["level_above"],
        elevation_threshold_m=doc["elevation_threshold_m"],
        valid_from=doc["valid_from"],
        valid_until=doc["valid_until"],
        source_name=doc["source_name"],
        source_url=doc["source_url"],
        published_at=doc["published_at"],
        note=note,
    )


# --- writes ----------------------------------------------------------------------------------


async def create_bulletin(db: Database, editor_id: uuid.UUID, payload: BulletinIn) -> Document:
    doc = _build(payload, None)
    validate_fields(doc)
    await check_areas(db, doc["area_ids"])
    doc = m.new_document(AVALANCHE_BULLETINS, **doc)
    stamp = m.now()
    doc.update({"created_by": editor_id, "created_at": stamp, "updated_at": stamp})
    await db[AVALANCHE_BULLETINS].insert_one(doc)
    return doc


async def get_bulletin(db: Database, bulletin_id: uuid.UUID) -> Document:
    doc = await db[AVALANCHE_BULLETINS].find_one({"_id": bulletin_id})
    if doc is None:
        raise AppError("not_found", 404, "Bulletin not found.")
    return doc


async def update_bulletin(
    db: Database, bulletin_id: uuid.UUID, payload: BulletinPatch
) -> tuple[Document, Document]:
    before = await get_bulletin(db, bulletin_id)
    changes = _build(payload, before)
    validate_fields(changes)
    await check_areas(db, changes["area_ids"])
    changes = m.touch(changes)
    await db[AVALANCHE_BULLETINS].update_one({"_id": bulletin_id}, {"$set": changes})
    return await get_bulletin(db, bulletin_id), before


# --- reads -----------------------------------------------------------------------------------


async def list_bulletins(db: Database, page: PageParams) -> BulletinList:
    query: Document = {}
    if page.cursor is not None:
        try:
            k = aware(datetime.fromisoformat(str(page.cursor.k)))
            last = uuid.UUID(page.cursor.id)
        except ValueError as exc:
            raise AppError(
                "validation_error",
                422,
                "The request is not valid.",
                {"fields": [{"field": "cursor", "issue": "invalid"}]},
            ) from exc
        query = {"$or": [{"valid_from": {"$lt": k}}, {"valid_from": k, "_id": {"$lt": last}}]}
    cursor = db[AVALANCHE_BULLETINS].find(query).sort([("valid_from", -1), ("_id", -1)])
    docs = await cursor.limit(page.limit + 1).to_list(None)
    more = len(docs) > page.limit
    docs = docs[: page.limit]
    areas = await area_refs(db, docs)
    next_cursor = (
        encode_cursor(docs[-1]["valid_from"].isoformat(), docs[-1]["_id"]) if more else None
    )
    return BulletinList(items=[to_out(d, areas) for d in docs], next_cursor=next_cursor)


async def trail_bulletins(db: Database, trail: Document, locale: str) -> list[PublicBulletin]:
    """Active bulletins for the areas (massifs, protected areas, counties) the trail crosses."""
    area_ids = await db[m.TRAIL_AREAS].distinct("area_id", {"trail_id": trail["_id"]})
    if not area_ids:
        return []
    query = {**active_filter(m.now()), "area_ids": {"$in": area_ids}}
    docs = await db[AVALANCHE_BULLETINS].find(query).sort("published_at", -1).to_list(None)
    return [public(doc, locale) for doc in docs]


# Areas are drawn on a map of the whole country: ~100 m of detail is enough and keeps it light.
_MAP_SIMPLIFY_DEG = 0.001


async def map_areas(db: Database, locale: str) -> list[MapArea]:
    """Every area with an active official bulletin, newest bulletin first, for the winter map."""
    docs = (
        await db[AVALANCHE_BULLETINS]
        .find(active_filter(m.now()))
        .sort("published_at", -1)
        .to_list(None)
    )
    ids = list({area_id for doc in docs for area_id in doc["area_ids"]})
    areas = {
        a["_id"]: a async for a in db[m.AREAS].find({"_id": {"$in": ids}}, {"name": 1, "geom": 1})
    }
    items: list[MapArea] = []
    seen: set[uuid.UUID] = set()
    for doc in docs:
        for area_id in doc["area_ids"]:
            area = areas.get(area_id)
            if area is None or area_id in seen or not area.get("geom"):
                continue
            seen.add(area_id)  # The newest bulletin of an area is the one shown.
            geometry = shape(area["geom"]).simplify(_MAP_SIMPLIFY_DEG, preserve_topology=True)
            items.append(
                MapArea(
                    area_name=area.get("name"),
                    geometry=mapping(geometry),
                    bulletin=public(doc, locale),
                )
            )
    return items
