"""Create, read, update, delete and list collections of trails and plans.

Visibility: `private` is for the owner only; `link` and `public` are readable by anyone who has
the id. A plan is shown to a reader only when they own it or it is shared by link: a private plan
in a public collection stays hidden from everyone but its owner. The e-mail of the owner never
leaves this module.
"""

import uuid
from datetime import datetime
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Cursor, PageParams, encode_cursor
from montaro_api.modules.collections.schema import COLLECTIONS
from montaro_api.modules.collections.schemas import (
    Collection,
    CollectionCreate,
    CollectionItem,
    CollectionPage,
    CollectionPatch,
    CollectionSummary,
    ItemsReplace,
    Owner,
)
from montaro_api.modules.plans.schema import PLANS
from montaro_api.modules.plans.service import to_summary as plan_summary
from montaro_api.modules.trails.service import summaries as trail_summaries

MAX_COLLECTIONS = 100


def _now() -> datetime:
    """Now at millisecond precision, which is what MongoDB stores."""
    stamp = m.now()
    return stamp.replace(microsecond=stamp.microsecond // 1000 * 1000)


def _not_found() -> AppError:
    return AppError("not_found", 404, "Collection not found.")


def _invalid_cursor() -> AppError:
    return AppError(
        "validation_error",
        422,
        "The request is not valid.",
        {"fields": [{"field": "cursor", "issue": "invalid"}]},
    )


def to_summary(doc: Document, contains: tuple[str, uuid.UUID] | None = None) -> CollectionSummary:
    return CollectionSummary(
        id=doc["_id"],
        name=doc["name"],
        description=doc["description"],
        visibility=doc["visibility"],
        item_count=len(doc["items"]),
        contains=(
            None
            if contains is None
            else any((r["type"], r["id"]) == contains for r in doc["items"])
        ),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


async def create(db: Database, user_id: uuid.UUID, payload: CollectionCreate) -> CollectionSummary:
    if await db[COLLECTIONS].count_documents({"user_id": user_id}) >= MAX_COLLECTIONS:
        raise AppError(
            "collection_limit_reached",
            422,
            f"You can keep at most {MAX_COLLECTIONS} collections.",
            {"limit": MAX_COLLECTIONS},
        )
    stamp = _now()
    doc: Document = {
        "_id": uuid.uuid4(),
        "user_id": user_id,
        "name": payload.name,
        "description": payload.description,
        "visibility": payload.visibility,
        "items": [],
        "created_at": stamp,
        "updated_at": stamp,
    }
    await db[COLLECTIONS].insert_one(doc)
    return to_summary(doc)


async def _owner(db: Database, user_id: uuid.UUID) -> Owner:
    user = await db[m.USERS].find_one({"_id": user_id}, {"display_name": 1})
    name = user["display_name"] if user else ""
    return Owner(id=user_id, display_name=name)


async def _items(
    db: Database, doc: Document, viewer_id: uuid.UUID | None, locale: str
) -> list[CollectionItem]:
    refs: list[Document] = doc["items"]
    trail_ids = [r["id"] for r in refs if r["type"] == "trail"]
    plan_ids = [r["id"] for r in refs if r["type"] == "plan"]
    trails = {t["_id"]: t async for t in db[m.TRAILS].find({"_id": {"$in": trail_ids}})}
    trail_by_id = {s.id: s for s in await trail_summaries(db, list(trails.values()), locale)}
    plans = {
        p["_id"]: p
        async for p in db[PLANS].find({"_id": {"$in": plan_ids}}, {"waypoints": 0, "geometry": 0})
        if p["visibility"] == "link" or p["user_id"] == viewer_id
    }
    items: list[CollectionItem] = []
    for position, ref in enumerate(refs):
        if ref["type"] == "trail" and ref["id"] in trails:
            items.append(
                CollectionItem(
                    type="trail",
                    id=ref["id"],
                    position=position,
                    trail=trail_by_id[str(ref["id"])],
                    plan=None,
                )
            )
        elif ref["type"] == "plan" and ref["id"] in plans:
            items.append(
                CollectionItem(
                    type="plan",
                    id=ref["id"],
                    position=position,
                    trail=None,
                    plan=plan_summary(plans[ref["id"]]),
                )
            )
    return items


async def get(
    db: Database, collection_id: uuid.UUID, viewer_id: uuid.UUID | None, locale: str
) -> Collection:
    doc = await db[COLLECTIONS].find_one({"_id": collection_id})
    if doc is None or (doc["user_id"] != viewer_id and doc["visibility"] == "private"):
        raise _not_found()
    return Collection(
        id=doc["_id"],
        name=doc["name"],
        description=doc["description"],
        visibility=doc["visibility"],
        owner=await _owner(db, doc["user_id"]),
        items=await _items(db, doc, viewer_id, locale),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


async def update(
    db: Database, user_id: uuid.UUID, collection_id: uuid.UUID, patch: CollectionPatch
) -> CollectionSummary:
    doc = await db[COLLECTIONS].find_one({"_id": collection_id, "user_id": user_id})
    if doc is None:
        raise _not_found()
    changes: dict[str, Any] = {
        field: getattr(patch, field)
        for field in ("name", "description", "visibility")
        if field in patch.model_fields_set
    }
    if changes:
        changes = {**m.touch(changes), "updated_at": _now()}
        await db[COLLECTIONS].update_one({"_id": collection_id}, {"$set": changes})
        doc.update(changes)
    return to_summary(doc)


async def delete(db: Database, user_id: uuid.UUID, collection_id: uuid.UUID) -> None:
    result = await db[COLLECTIONS].delete_one({"_id": collection_id, "user_id": user_id})
    if result.deleted_count == 0:
        raise _not_found()


async def replace_items(
    db: Database, user_id: uuid.UUID, collection_id: uuid.UUID, payload: ItemsReplace
) -> CollectionSummary:
    """Replaces the list in the order sent; a repeated item keeps its first place."""
    doc = await db[COLLECTIONS].find_one({"_id": collection_id, "user_id": user_id})
    if doc is None:
        raise _not_found()
    seen: set[tuple[str, uuid.UUID]] = set()
    refs: list[Document] = []
    for item in payload.items:
        if (item.type, item.id) not in seen:
            seen.add((item.type, item.id))
            refs.append({"type": item.type, "id": item.id})

    trail_ids = [r["id"] for r in refs if r["type"] == "trail"]
    plan_ids = [r["id"] for r in refs if r["type"] == "plan"]
    found_trails = {t["_id"] async for t in db[m.TRAILS].find({"_id": {"$in": trail_ids}}, {})}
    found_plans = {
        p["_id"]
        async for p in db[PLANS].find(
            {"_id": {"$in": plan_ids}, "$or": [{"user_id": user_id}, {"visibility": "link"}]}, {}
        )
    }
    for ref in refs:
        known = found_trails if ref["type"] == "trail" else found_plans
        if ref["id"] not in known:
            raise AppError(
                "collection_item_not_found",
                422,
                "An item of the list does not exist.",
                {"type": ref["type"], "id": str(ref["id"])},
            )

    changes = {**m.touch({"items": refs}), "updated_at": _now()}
    await db[COLLECTIONS].update_one({"_id": collection_id}, {"$set": changes})
    doc.update(changes)
    return to_summary(doc)


def _after(cursor: Cursor) -> Document:
    try:
        created_at = datetime.fromisoformat(str(cursor.k))
        last_id = uuid.UUID(cursor.id)
    except ValueError as exc:
        raise _invalid_cursor() from exc
    return {
        "$or": [
            {"created_at": {"$lt": created_at}},
            {"created_at": created_at, "_id": {"$lt": last_id}},
        ]
    }


async def list_collections(
    db: Database,
    user_id: uuid.UUID,
    page: PageParams,
    contains: tuple[str, uuid.UUID] | None = None,
) -> CollectionPage:
    """The user's own collections, newest first."""
    query: Document = {"user_id": user_id}
    if page.cursor:
        query.update(_after(page.cursor))
    rows = [
        r
        async for r in db[COLLECTIONS]
        .find(query)
        .sort([("created_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
    ]
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    next_cursor = (
        encode_cursor(rows[-1]["created_at"].isoformat(), rows[-1]["_id"]) if has_more else None
    )
    return CollectionPage(items=[to_summary(r, contains) for r in rows], next_cursor=next_cursor)
