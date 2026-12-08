"""Setting, removing and reading trail verifications.

A verification stores the geometry hash of the trail at the time. It is `stale` when the trail's
current geometry hashes differently (the trail changed in OSM after the team checked it).
"""

import uuid
from datetime import UTC, date, datetime
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Page, PageParams, encode_cursor
from montaro_api.modules.trail_exits.service import geometry_hash
from montaro_api.modules.trail_verification.schema import TRAIL_VERIFICATIONS
from montaro_api.modules.trail_verification.schemas import (
    AdminVerification,
    PublicVerification,
    VerificationIn,
    VerifiedTrail,
)


def _day(value: datetime) -> date:
    return value.astimezone(UTC).date()


def is_stale(doc: Document, trail: Document) -> bool:
    return bool(doc["geometry_hash_at_verification"] != geometry_hash(trail["geom"]))


def public_view(doc: Document, trail: Document) -> PublicVerification:
    return PublicVerification(
        verified_at=_day(doc["verified_at"]),
        method=doc["method"],
        source_url=doc.get("source_url"),
        stale=is_stale(doc, trail),
    )


def admin_view(doc: Document, trail: Document) -> AdminVerification:
    return AdminVerification(
        **public_view(doc, trail).model_dump(),
        note=doc.get("note"),
        verified_by=doc.get("verified_by"),
    )


def audit_view(doc: Document | None) -> dict[str, Any] | None:
    """The verification as plain JSON-like data for `audit_log` (before and after states)."""
    if doc is None:
        return None
    return {
        "trail_id": str(doc["trail_id"]),
        "verified_at": _day(doc["verified_at"]).isoformat(),
        "method": doc["method"],
        "source_url": doc.get("source_url"),
        "note": doc.get("note"),
        "verified_by": str(doc["verified_by"]) if doc.get("verified_by") else None,
        "geometry_hash_at_verification": doc["geometry_hash_at_verification"],
    }


async def find(db: Database, trail: Document) -> Document | None:
    return await db[TRAIL_VERIFICATIONS].find_one({"_id": trail["_id"]})


async def require(db: Database, trail: Document) -> Document:
    doc = await find(db, trail)
    if doc is None:
        raise AppError("verification_not_found", 404, "This trail has no verification.")
    return doc


async def upsert(
    db: Database, trail: Document, payload: VerificationIn, editor_id: uuid.UUID
) -> tuple[Document, Document | None]:
    """Stores the verification of the trail's current geometry; returns (after, before)."""
    before = await find(db, trail)
    doc: Document = {
        "_id": trail["_id"],
        "trail_id": trail["_id"],
        "verified_at": datetime(
            payload.verified_at.year, payload.verified_at.month, payload.verified_at.day, tzinfo=UTC
        ),
        "method": payload.method,
        "source_url": payload.source_url,
        "note": payload.note,
        "verified_by": editor_id,
        "geometry_hash_at_verification": geometry_hash(trail["geom"]),
    }
    await db[TRAIL_VERIFICATIONS].replace_one({"_id": trail["_id"]}, doc, upsert=True)
    return doc, before


async def remove(db: Database, trail: Document) -> Document:
    before = await require(db, trail)
    await db[TRAIL_VERIFICATIONS].delete_one({"_id": trail["_id"]})
    return before


async def list_verified(db: Database, params: PageParams) -> Page[VerifiedTrail]:
    """Newest verification first; `stale` is computed against each trail's current geometry."""
    query: dict[str, Any] = {}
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
        query["$or"] = [
            {"verified_at": {"$lt": when}},
            {"verified_at": when, "_id": {"$lt": last}},
        ]
    docs = (
        await db[TRAIL_VERIFICATIONS]
        .find(query)
        .sort([("verified_at", -1), ("_id", -1)])
        .limit(params.limit + 1)
        .to_list(params.limit + 1)
    )
    more = len(docs) > params.limit
    docs = docs[: params.limit]
    trails = {
        t["_id"]: t
        async for t in db[m.TRAILS].find(
            {"_id": {"$in": [d["trail_id"] for d in docs]}},
            {"slug": 1, "name": 1, "geom": 1},
        )
    }
    items: list[VerifiedTrail] = []
    for doc in docs:
        trail = trails.get(doc["trail_id"])
        if trail is None:
            continue
        items.append(
            VerifiedTrail(
                **admin_view(doc, trail).model_dump(),
                trail_id=doc["trail_id"],
                slug=trail.get("slug"),
                name=trail.get("name"),
            )
        )
    next_cursor = None
    if more and docs:
        next_cursor = encode_cursor(docs[-1]["verified_at"].isoformat(), docs[-1]["_id"])
    return Page[VerifiedTrail](items=items, next_cursor=next_cursor)
