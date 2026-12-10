"""Trail reviews: list with a summary, create or update one's own, delete it, mark one helpful.

Only `visible` reviews count in the summary and are listed to others; a hidden review is still
listed to its author. A user has at most one review per trail.
"""

import uuid
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Cursor, PageParams, encode_cursor
from montaro_api.modules.entitlements.service import public_badges
from montaro_api.modules.reviews.schema import REVIEW_HELPFUL, REVIEWS
from montaro_api.modules.reviews.schemas import (
    Review,
    ReviewAuthor,
    ReviewIn,
    ReviewPage,
    ReviewSummary,
    Sort,
)
from montaro_api.modules.trails.service import get_active_trail_by_slug
from montaro_api.modules.trust.service import TrustQuota

DAILY_LIMIT = 10
RO_TZ = ZoneInfo("Europe/Bucharest")
SORT_KEYS = {"recent": "created_at", "helpful": "helpful_count"}


def _invalid(field: str, issue: str) -> AppError:
    return AppError(
        "validation_error",
        422,
        "The request is not valid.",
        {"fields": [{"field": field, "issue": issue}]},
    )


def today() -> date:
    """Today in Romania, where the hikes happen."""
    return datetime.now(RO_TZ).date()


async def require_verified(db: Database, user_id: uuid.UUID) -> Document:
    user = await db[m.USERS].find_one({"_id": user_id})
    if user is None:
        raise AppError("unauthorized", 401, "Authentication required.")
    if user.get("email_verified_at") is None:
        raise AppError("email_not_verified", 403, "Verify your email address first.")
    return user


async def _trail_any_status(db: Database, slug: str) -> Document:
    trail = await db[m.TRAILS].find_one({"slug": slug}, {"_id": 1})
    if trail is None:
        raise AppError("not_found", 404, "Trail not found.")
    return trail


async def to_reviews(db: Database, docs: list[Document]) -> list[Review]:
    ids = list({d["user_id"] for d in docs})
    names = {
        u["_id"]: u.get("display_name") or ""
        async for u in db[m.USERS].find({"_id": {"$in": ids}}, {"display_name": 1})
    }
    badges = await public_badges(db, ids)
    return [
        Review(
            id=str(d["_id"]),
            author=ReviewAuthor(
                id=str(d["user_id"]),
                display_name=names.get(d["user_id"], ""),
                badge=badges.get(d["user_id"]),
            ),
            rating=d["rating"],
            text=d["text"],
            hiked_on=d["hiked_on"],
            helpful_count=d["helpful_count"],
            created_at=d["created_at"],
            updated_at=d["updated_at"],
        )
        for d in docs
    ]


async def summary(db: Database, trail_id: uuid.UUID) -> ReviewSummary:
    """Count, average (one decimal, `null` without reviews) and distribution of visible reviews."""
    distribution = {str(r): 0 for r in range(1, 6)}
    pipeline: list[Document] = [
        {"$match": {"trail_id": trail_id, "status": "visible"}},
        {"$group": {"_id": "$rating", "n": {"$sum": 1}}},
    ]
    async for row in await db[REVIEWS].aggregate(pipeline):
        distribution[str(row["_id"])] = row["n"]
    count = sum(distribution.values())
    total = sum(int(k) * n for k, n in distribution.items())
    average = round(total / count, 1) if count else None
    return ReviewSummary(count=count, average=average, distribution=distribution)


def _after(cursor: Cursor, sort: Sort) -> Document:
    key = SORT_KEYS[sort]
    try:
        last_id = uuid.UUID(cursor.id)
        if sort == "recent":
            value: Any = datetime.fromisoformat(str(cursor.k))
        elif isinstance(cursor.k, int) and not isinstance(cursor.k, bool):
            value = cursor.k
        else:
            raise ValueError
    except ValueError as exc:
        raise _invalid("cursor", "invalid") from exc
    return {"$or": [{key: {"$lt": value}}, {key: value, "_id": {"$lt": last_id}}]}


async def list_reviews(
    db: Database, slug: str, page: PageParams, sort: Sort, viewer_id: uuid.UUID | None
) -> ReviewPage:
    trail = await get_active_trail_by_slug(db, slug)
    shown: Document = {"status": "visible"}
    if viewer_id is not None:
        shown = {"$or": [shown, {"user_id": viewer_id}]}
    conditions: list[Document] = [{"trail_id": trail["_id"]}, shown]
    if page.cursor:
        conditions.append(_after(page.cursor, sort))
    key = SORT_KEYS[sort]
    rows = [
        r
        async for r in db[REVIEWS]
        .find({"$and": conditions})
        .sort([(key, -1), ("_id", -1)])
        .limit(page.limit + 1)
    ]
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    next_cursor = None
    if has_more:
        last = rows[-1]
        k = last[key].isoformat() if sort == "recent" else last[key]
        next_cursor = encode_cursor(k, last["_id"])
    return ReviewPage(
        items=await to_reviews(db, rows),
        next_cursor=next_cursor,
        summary=await summary(db, trail["_id"]),
    )


async def upsert_review(
    db: Database,
    user_id: uuid.UUID,
    slug: str,
    payload: ReviewIn,
    quota: TrustQuota | None = None,
) -> Review:
    """Creates the user's review of the trail, or updates it. A hidden review stays hidden.

    With `quota`, a new account cannot post links and has a stricter daily limit (#119)."""
    if payload.hiked_on > today():
        raise _invalid("hiked_on", "in_future")
    if quota is not None:
        quota.check_links(payload.text)
    trail = await get_active_trail_by_slug(db, slug)
    key = {"trail_id": trail["_id"], "user_id": user_id}
    fields = {
        "rating": payload.rating,
        "text": payload.text.strip(),
        "hiked_on": payload.hiked_on.isoformat(),
    }
    if await db[REVIEWS].count_documents(key, limit=1) == 0:
        now = m.now()
        if quota is not None:
            await quota.check_daily_limit(now)
        recent = await db[REVIEWS].count_documents(
            {"user_id": user_id, "created_at": {"$gt": now - timedelta(days=1)}}
        )
        if recent >= DAILY_LIMIT:
            raise AppError(
                "rate_limited",
                429,
                f"At most {DAILY_LIMIT} reviews per day.",
                headers={"Retry-After": "3600"},
            )
        doc: Document = {
            "_id": uuid.uuid4(),
            **key,
            **fields,
            "status": "visible",
            "helpful_count": 0,
            "created_at": now,
            "updated_at": now,
        }
        try:
            await db[REVIEWS].insert_one(doc)
        except DuplicateKeyError:
            pass  # created by a concurrent request: update it below
        else:
            stored = await db[REVIEWS].find_one({"_id": doc["_id"]})
            if stored is None:  # deleted by a concurrent request
                raise AppError("conflict", 409, "The review changed meanwhile; try again.")
            return (await to_reviews(db, [stored]))[0]
    updated = await db[REVIEWS].find_one_and_update(
        key, {"$set": m.touch(fields)}, return_document=ReturnDocument.AFTER
    )
    if updated is None:  # deleted by a concurrent request
        raise AppError("conflict", 409, "The review changed meanwhile; try again.")
    return (await to_reviews(db, [updated]))[0]


async def delete_review_by_id(db: Database, review_id: uuid.UUID) -> None:
    await db[REVIEW_HELPFUL].delete_many({"review_id": review_id})
    await db[REVIEWS].delete_one({"_id": review_id})


async def delete_own_review(db: Database, user_id: uuid.UUID, slug: str) -> None:
    """Idempotent; works on retired trails too, so users can always remove what they wrote."""
    trail = await _trail_any_status(db, slug)
    review = await db[REVIEWS].find_one({"trail_id": trail["_id"], "user_id": user_id}, {"_id": 1})
    if review is not None:
        await delete_review_by_id(db, review["_id"])


async def mark_helpful(db: Database, user_id: uuid.UUID, review_id: uuid.UUID) -> int:
    """Once per user: marking again keeps the count. Not allowed for one's own review."""
    review = await db[REVIEWS].find_one({"_id": review_id, "status": "visible"})
    if review is None:
        raise AppError("not_found", 404, "Review not found.")
    if review["user_id"] == user_id:
        raise AppError("own_review", 422, "You cannot mark your own review as helpful.")
    try:
        await db[REVIEW_HELPFUL].insert_one(
            {"_id": uuid.uuid4(), "review_id": review_id, "user_id": user_id, "created_at": m.now()}
        )
    except DuplicateKeyError:
        return int(review["helpful_count"])
    updated = await db[REVIEWS].find_one_and_update(
        {"_id": review_id},
        {"$inc": {"helpful_count": 1}},
        return_document=ReturnDocument.AFTER,
    )
    return int(updated["helpful_count"]) if updated else 0
