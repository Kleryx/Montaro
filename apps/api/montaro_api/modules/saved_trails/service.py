"""Save, unsave and list the trails of a user."""

import uuid
from datetime import datetime

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Cursor, PageParams, encode_cursor
from montaro_api.modules.saved_trails.schema import SAVED_TRAILS
from montaro_api.modules.saved_trails.schemas import SavedTrail, SavedTrailPage
from montaro_api.modules.trails.service import summaries

MAX_SAVED = 2000


def _invalid_cursor() -> AppError:
    return AppError(
        "validation_error",
        422,
        "The request is not valid.",
        {"fields": [{"field": "cursor", "issue": "invalid"}]},
    )


async def save(db: Database, user_id: uuid.UUID, trail_id: uuid.UUID) -> None:
    """Idempotent: saving a trail twice keeps one document and the first `saved_at`."""
    if await db[m.TRAILS].count_documents({"_id": trail_id}, limit=1) == 0:
        raise AppError("trail_not_found", 404, "Trail not found.")
    key = {"user_id": user_id, "trail_id": trail_id}
    if await db[SAVED_TRAILS].count_documents(key, limit=1):
        return
    if await db[SAVED_TRAILS].count_documents({"user_id": user_id}) >= MAX_SAVED:
        raise AppError(
            "saved_limit_reached",
            422,
            f"You can save at most {MAX_SAVED} trails.",
            {"limit": MAX_SAVED},
        )
    await db[SAVED_TRAILS].update_one(
        key,
        {"$setOnInsert": {"_id": uuid.uuid4(), "saved_at": m.now()}},
        upsert=True,
    )


async def unsave(db: Database, user_id: uuid.UUID, trail_id: uuid.UUID) -> None:
    await db[SAVED_TRAILS].delete_one({"user_id": user_id, "trail_id": trail_id})


def _after(cursor: Cursor) -> Document:
    try:
        saved_at = datetime.fromisoformat(str(cursor.k))
        last_id = uuid.UUID(cursor.id)
    except ValueError as exc:
        raise _invalid_cursor() from exc
    return {
        "$or": [
            {"saved_at": {"$lt": saved_at}},
            {"saved_at": saved_at, "_id": {"$lt": last_id}},
        ]
    }


async def _trails_by_id(db: Database, ids: list[uuid.UUID]) -> dict[uuid.UUID, Document]:
    return {t["_id"]: t async for t in db[m.TRAILS].find({"_id": {"$in": ids}})}


async def list_saved(
    db: Database, user_id: uuid.UUID, page: PageParams, locale: str
) -> SavedTrailPage:
    """Newest first. Retired trails stay in the list with `status: "retired"`."""
    query: Document = {"user_id": user_id}
    if page.cursor:
        query.update(_after(page.cursor))
    rows = [
        r
        async for r in db[SAVED_TRAILS]
        .find(query)
        .sort([("saved_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
    ]
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    trails = await _trails_by_id(db, [r["trail_id"] for r in rows])
    present = [r for r in rows if r["trail_id"] in trails]
    by_id = {s.id: s for s in await summaries(db, [trails[r["trail_id"]] for r in present], locale)}
    items = [SavedTrail(trail=by_id[str(r["trail_id"])], saved_at=r["saved_at"]) for r in present]
    next_cursor = (
        encode_cursor(rows[-1]["saved_at"].isoformat(), rows[-1]["_id"]) if has_more else None
    )
    return SavedTrailPage(items=items, next_cursor=next_cursor)


async def saved_ids(db: Database, user_id: uuid.UUID) -> list[str]:
    ids = [r["trail_id"] async for r in db[SAVED_TRAILS].find({"user_id": user_id})]
    existing = await _trails_by_id(db, ids)
    return [str(i) for i in ids if i in existing]
