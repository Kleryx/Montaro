"""Guide profiles: only users who hold the global `guide` role (granted through #120), who are
not deleted or banned, appear publicly; the profile itself is private until the guide publishes
it."""

import uuid
from typing import Any

from pymongo import ReturnDocument

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import PageParams, encode_cursor
from montaro_api.core.text import normalize
from montaro_api.modules.guides.schema import GUIDE_PROFILES
from montaro_api.modules.guides.schemas import (
    AreaRef,
    GuideProfile,
    GuideProfileIn,
    GuideSummary,
)

NOT_FOUND = AppError("not_found", 404, "Guide not found.")


async def active_guide_ids(db: Database, among: list[uuid.UUID] | None = None) -> set[uuid.UUID]:
    """Users with the global `guide` role whose account is neither deleted nor banned now."""
    roles: dict[str, Any] = {"role": "guide", "scope_type": None}
    if among is not None:
        roles["user_id"] = {"$in": among}
    holders = await db[m.USER_ROLES].distinct("user_id", roles)
    if not holders:
        return set()
    users = db[m.USERS].find(
        {
            "_id": {"$in": holders},
            "deleted_at": None,
            "$or": [{"banned_until": None}, {"banned_until": {"$lte": m.now()}}],
        },
        {"_id": 1},
    )
    return {u["_id"] async for u in users}


async def _areas(db: Database, area_ids: list[uuid.UUID]) -> dict[uuid.UUID, str]:
    if not area_ids:
        return {}
    cursor = db[m.AREAS].find({"_id": {"$in": area_ids}, "status": "active"}, {"name": 1})
    return {a["_id"]: a["name"] async for a in cursor}


def _area_refs(doc: dict[str, Any], names: dict[uuid.UUID, str]) -> list[AreaRef]:
    refs = [AreaRef(id=i, name=names[i]) for i in doc["area_ids"] if i in names]
    return sorted(refs, key=lambda a: normalize(a.name) or "")


def _profile(doc: dict[str, Any], names: dict[uuid.UUID, str]) -> GuideProfile:
    return GuideProfile(
        user_id=doc["_id"],
        display_name=doc["display_name"],
        languages=doc["languages"],
        areas=_area_refs(doc, names),
        bio=doc["bio"],
        certifications_text=doc["certifications_text"],
        contact_url=doc["contact_url"],
        public=doc["public"],
        updated_at=doc["updated_at"],
    )


async def put_profile(db: Database, user_id: uuid.UUID, body: GuideProfileIn) -> GuideProfile:
    names = await _areas(db, body.area_ids)
    unknown = [str(i) for i in body.area_ids if i not in names]
    if unknown:
        raise AppError(
            "validation_error",
            422,
            "The request is not valid.",
            {"fields": [{"field": "area_ids", "issue": "unknown", "values": unknown}]},
        )
    stamp = m.now()
    fields = body.model_dump()
    fields["display_name_normalized"] = normalize(body.display_name)
    fields["updated_at"] = stamp
    doc = await db[GUIDE_PROFILES].find_one_and_update(
        {"_id": user_id},
        {"$set": fields, "$setOnInsert": {"created_at": stamp}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    if doc is None:  # an upsert always returns the document
        raise NOT_FOUND
    return _profile(doc, names)


async def list_guides(
    db: Database, area_id: uuid.UUID | None, page: PageParams
) -> tuple[list[GuideSummary], str | None]:
    """Public profiles of active guides, by name; `area_id` keeps those working in that area."""
    active = await active_guide_ids(db)
    if not active:
        return [], None
    query: dict[str, Any] = {"_id": {"$in": list(active)}, "public": True}
    if area_id is not None:
        query["area_ids"] = area_id
    if page.cursor is not None:
        try:
            after = uuid.UUID(page.cursor.id)
        except ValueError as exc:
            raise AppError(
                "validation_error",
                422,
                "The request is not valid.",
                {"fields": [{"field": "cursor", "issue": "invalid"}]},
            ) from exc
        query["$or"] = [
            {"display_name_normalized": {"$gt": page.cursor.k}},
            {"display_name_normalized": page.cursor.k, "_id": {"$gt": after}},
        ]
    docs = (
        await db[GUIDE_PROFILES]
        .find(query)
        .sort([("display_name_normalized", 1), ("_id", 1)])
        .limit(page.limit + 1)
        .to_list(None)
    )
    more = len(docs) > page.limit
    docs = docs[: page.limit]
    names = await _areas(db, list({i for d in docs for i in d["area_ids"]}))
    items = [
        GuideSummary(
            user_id=d["_id"],
            display_name=d["display_name"],
            languages=d["languages"],
            areas=_area_refs(d, names),
        )
        for d in docs
    ]
    last = docs[-1] if docs else None
    cursor = encode_cursor(last["display_name_normalized"], last["_id"]) if more and last else None
    return items, cursor


async def get_guide(db: Database, user_id: uuid.UUID) -> GuideProfile:
    """A public profile of an active guide; anything else is `404`, so nothing leaks."""
    doc = await db[GUIDE_PROFILES].find_one({"_id": user_id, "public": True})
    if doc is None or user_id not in await active_guide_ids(db, [user_id]):
        raise NOT_FOUND
    return _profile(doc, await _areas(db, doc["area_ids"]))
