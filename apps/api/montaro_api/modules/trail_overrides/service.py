"""Editors' local corrections of trails: validation, storage and immediate application.

The application itself is `montaro_pipelines.osm.overrides.apply_trail_overrides`, the same code
the OSM import runs (#193), called in a worker thread with a synchronous MongoDB connection.
"""

import asyncio
import uuid
from datetime import UTC, datetime
from functools import lru_cache
from typing import Any

import structlog
from pydantic import HttpUrl, TypeAdapter, ValidationError
from pymongo import MongoClient

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Page, PageParams, encode_cursor
from montaro_api.modules.trail_overrides.schemas import (
    CreatedBy,
    ListedOverride,
    Override,
    OverrideIn,
)

log = structlog.get_logger()
_HTTPS = TypeAdapter(HttpUrl)

TEXT_LIMITS = {"name": 200, "description": 5000, "from_name": 200, "to_name": 200}
BOOL_FIELDS = ("direction_reversed", "hidden")
URL_MAX = 2000


def invalid_value(field: str, issue: str) -> AppError:
    return AppError(
        "invalid_override_value",
        422,
        "The value is not valid for this field.",
        {"field": field, "issue": issue},
    )


def https_url(value: str, field: str) -> str:
    value = value.strip()
    if len(value) > URL_MAX or not value.startswith("https://"):
        raise invalid_value(field, "https_url_required")
    try:
        _HTTPS.validate_python(value)
    except ValidationError:
        raise invalid_value(field, "https_url_required") from None
    return value


def validate_value(field: str, value: Any) -> Any:
    """The normalized value of a field, or `422 invalid_override_value`."""
    if field not in m.OVERRIDE_FIELDS:
        raise AppError("not_found", 404, "Unknown override field.")
    if field in TEXT_LIMITS:
        if not isinstance(value, str) or not value.strip():
            raise invalid_value(field, "text_required")
        if len(value.strip()) > TEXT_LIMITS[field]:
            raise invalid_value(field, "too_long")
        return value.strip()
    if field in BOOL_FIELDS:
        if not isinstance(value, bool):
            raise invalid_value(field, "bool_required")
        return value
    if field == "sac_scale_max":
        if value not in m.SAC_SCALES:
            raise invalid_value(field, "unknown_sac_scale")
        return value
    if not isinstance(value, str):  # website
        raise invalid_value(field, "https_url_required")
    return https_url(value, field)


async def find_trail(db: Database, slug: str) -> Document:
    """The trail whatever its status: a hidden trail must stay editable to be shown again."""
    trail = await db[m.TRAILS].find_one({"slug": slug})
    if trail is None:
        raise AppError("trail_not_found", 404, "Trail not found.")
    return trail


async def _authors(db: Database, ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    if not ids:
        return {}
    return {
        u["_id"]: u["display_name"]
        async for u in db[m.USERS].find({"_id": {"$in": list(ids)}}, {"display_name": 1})
    }


def to_override(doc: Document, authors: dict[uuid.UUID, str]) -> Override:
    return Override(**_fields(doc, authors))


def _fields(doc: Document, authors: dict[uuid.UUID, str]) -> dict[str, Any]:
    author = doc.get("created_by")
    return {
        "id": doc["_id"],
        "field": doc["field"],
        "value": doc["value"],
        "reason": doc["reason"],
        "source_url": doc.get("source_url"),
        "status": doc["status"],
        "created_by": CreatedBy(id=author, display_name=authors.get(author) if author else None),
        "created_at": doc["created_at"],
        "geometry_hash_at_creation": doc.get("geometry_hash_at_creation"),
    }


def audit_view(doc: Document | None) -> dict[str, Any] | None:
    if doc is None:
        return None
    return {
        "trail_id": str(doc["trail_id"]),
        "field": doc["field"],
        "value": doc["value"],
        "reason": doc["reason"],
        "source_url": doc.get("source_url"),
        "status": doc["status"],
        "geometry_hash_at_creation": doc.get("geometry_hash_at_creation"),
    }


async def list_for_trail(db: Database, trail: Document) -> list[Override]:
    docs = await db[m.TRAIL_OVERRIDES].find({"trail_id": trail["_id"]}).sort("field", 1).to_list(20)
    authors = await _authors(db, {d["created_by"] for d in docs if d.get("created_by")})
    return [to_override(d, authors) for d in docs]


async def upsert(
    db: Database, trail: Document, field: str, payload: OverrideIn, editor_id: uuid.UUID
) -> tuple[Document, Document | None]:
    """Stores the override (always `active`, with the trail's current geometry hash)."""
    value = validate_value(field, payload.value)
    source_url = https_url(payload.source_url, "source_url") if payload.source_url else None
    before = await db[m.TRAIL_OVERRIDES].find_one({"trail_id": trail["_id"], "field": field})
    fields: Document = {
        "value": value,
        "reason": payload.reason.strip(),
        "source_url": source_url,
        "status": "active",
        "created_by": editor_id,
        "geometry_hash_at_creation": trail.get("geometry_hash"),
        "updated_at": m.now(),
    }
    await db[m.TRAIL_OVERRIDES].update_one(
        {"trail_id": trail["_id"], "field": field},
        {
            "$set": fields,
            "$setOnInsert": {"_id": uuid.uuid4(), "created_at": m.now()},
        },
        upsert=True,
    )
    after = await db[m.TRAIL_OVERRIDES].find_one({"trail_id": trail["_id"], "field": field})
    assert after is not None
    return after, before


async def remove(db: Database, trail: Document, field: str) -> Document:
    if field not in m.OVERRIDE_FIELDS:
        raise AppError("not_found", 404, "Unknown override field.")
    before = await db[m.TRAIL_OVERRIDES].find_one_and_delete(
        {"trail_id": trail["_id"], "field": field}
    )
    if before is None:
        raise AppError("override_not_found", 404, "This trail has no such override.")
    return before


async def confirm(db: Database, override_id: uuid.UUID) -> tuple[Document, Document, Document]:
    """The override is reviewed: it takes the trail's current geometry hash and is `active`.

    Returns `(after, before, trail)`.
    """
    before = await db[m.TRAIL_OVERRIDES].find_one({"_id": override_id})
    if before is None:
        raise AppError("override_not_found", 404, "Override not found.")
    trail = await db[m.TRAILS].find_one({"_id": before["trail_id"]})
    if trail is None:
        raise AppError("trail_not_found", 404, "Trail not found.")
    await db[m.TRAIL_OVERRIDES].update_one(
        {"_id": override_id},
        {
            "$set": {
                "status": "active",
                "geometry_hash_at_creation": trail.get("geometry_hash"),
                "updated_at": m.now(),
            }
        },
    )
    after = await db[m.TRAIL_OVERRIDES].find_one({"_id": override_id})
    assert after is not None
    return after, before, trail


async def list_by_status(db: Database, status: str, params: PageParams) -> Page[ListedOverride]:
    query: Document = {"status": status}
    if params.cursor is not None:
        try:
            when = datetime.fromisoformat(str(params.cursor.k))
            last = uuid.UUID(params.cursor.id)
        except ValueError as exc:
            raise AppError(
                "validation_error",
                422,
                "The request is not valid.",
                {"fields": [{"field": "cursor", "issue": "invalid"}]},
            ) from exc
        if when.tzinfo is None:
            when = when.replace(tzinfo=UTC)
        query["$or"] = [
            {"created_at": {"$lt": when}},
            {"created_at": when, "_id": {"$lt": last}},
        ]
    docs = (
        await db[m.TRAIL_OVERRIDES]
        .find(query)
        .sort([("created_at", -1), ("_id", -1)])
        .limit(params.limit + 1)
        .to_list(params.limit + 1)
    )
    more = len(docs) > params.limit
    docs = docs[: params.limit]
    authors = await _authors(db, {d["created_by"] for d in docs if d.get("created_by")})
    trails = {
        t["_id"]: t
        async for t in db[m.TRAILS].find(
            {"_id": {"$in": [d["trail_id"] for d in docs]}}, {"slug": 1, "name": 1}
        )
    }
    items = [
        ListedOverride(
            **_fields(d, authors),
            trail_id=d["trail_id"],
            slug=trails.get(d["trail_id"], {}).get("slug"),
            name=trails.get(d["trail_id"], {}).get("name"),
        )
        for d in docs
    ]
    next_cursor = (
        encode_cursor(docs[-1]["created_at"].isoformat(), docs[-1]["_id"]) if more and docs else None
    )
    return Page[ListedOverride](items=items, next_cursor=next_cursor)


# --- immediate application ----------------------------------------------------------------------


@lru_cache
def _sync_client() -> "MongoClient[Document]":
    return MongoClient(get_settings().mongodb_url, tz_aware=True, uuidRepresentation="standard")


def _apply_sync(trail_id: uuid.UUID) -> None:
    # Imported here: the OSM pipelines package depends on this one.
    from montaro_pipelines.osm.overrides import apply_trail_overrides  # noqa: PLC0415

    apply_trail_overrides(_sync_client().get_default_database(), trail_id)


async def apply_now(trail_id: uuid.UUID) -> None:
    """Applies (or reverts) the overrides of the trail now, with the pipeline's own function."""
    try:
        await asyncio.to_thread(_apply_sync, trail_id)
    except Exception as exc:
        log.warning("trail_overrides_apply_failed", trail_id=str(trail_id), error=str(exc))
        raise AppError(
            "overrides_not_applied",
            503,
            "The correction was saved but could not be applied yet; the next import applies it.",
        ) from exc
