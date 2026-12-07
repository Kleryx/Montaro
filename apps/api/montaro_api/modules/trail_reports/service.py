"""Create and list trail condition reports.

A report says what one hiker saw on `hiked_on`; it is shown with its date and freshness and is
never turned into an official alert. "Today" is the calendar day in Romania.
"""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Cursor, PageParams, encode_cursor
from montaro_api.modules.photos.schema import PHOTOS
from montaro_api.modules.trail_reports.schema import TRAIL_REPORTS
from montaro_api.modules.trail_reports.schemas import (
    AuthorOut,
    Condition,
    Freshness,
    TrailReport,
    TrailReportIn,
    TrailReportPage,
)
from montaro_api.modules.trails.service import get_active_trail_by_slug
from montaro_api.modules.trust.service import TrustQuota

ROMANIA = ZoneInfo("Europe/Bucharest")
MAX_AGE_DAYS = 30
RECENT_DAYS = 7
OLDER_DAYS = 30
DAILY_LIMIT = 5
RATE_WINDOW = timedelta(days=1)


def today() -> date:
    return m.now().astimezone(ROMANIA).date()


def freshness(hiked_on: date, on: date) -> Freshness:
    """`recent` up to 7 days after `hiked_on`, `older` 8 to 30 days, `old` after that."""
    days = (on - hiked_on).days
    if days <= RECENT_DAYS:
        return "recent"
    if days <= OLDER_DAYS:
        return "older"
    return "old"


def _stored(day: date) -> datetime:
    return datetime.combine(day, time(), tzinfo=UTC)


def _day(value: datetime) -> date:
    return value.date()


def _field_error(field: str, issue: str, message: str) -> AppError:
    return AppError(
        "validation_error", 422, message, {"fields": [{"field": field, "issue": issue}]}
    )


async def require_verified(db: Database, user_id: uuid.UUID) -> Document:
    user = await db[m.USERS].find_one({"_id": user_id})
    if user is None:
        raise AppError("unauthorized", 401, "Authentication required.")
    if user.get("email_verified_at") is None:
        raise AppError("email_not_verified", 403, "Verify your email address first.")
    return user


def _validate(payload: TrailReportIn) -> tuple[list[Condition], str | None]:
    current = today()
    if payload.hiked_on > current:
        raise _field_error("hiked_on", "in_future", "hiked_on cannot be in the future.")
    if payload.hiked_on < current - timedelta(days=MAX_AGE_DAYS):
        raise _field_error("hiked_on", "too_old", "hiked_on must be within the last 30 days.")
    conditions = list(payload.conditions)
    if len(set(conditions)) != len(conditions):
        raise _field_error("conditions", "duplicate", "Each condition can appear only once.")
    text = (payload.text or "").strip() or None
    return conditions, text


async def _check_rate(db: Database, author_id: uuid.UUID, now: datetime) -> None:
    window = {"author_id": author_id, "created_at": {"$gt": now - RATE_WINDOW}}
    if await db[TRAIL_REPORTS].count_documents(window) < DAILY_LIMIT:
        return
    oldest = await db[TRAIL_REPORTS].find_one(window, sort=[("created_at", 1)])
    created = oldest["created_at"] if oldest else now
    retry = max(1, int((created + RATE_WINDOW - now).total_seconds()))
    raise AppError(
        "rate_limited", 429, "At most 5 reports per day.",
        {"retry_after_s": retry}, headers={"Retry-After": str(retry)},
    )  # fmt: skip


async def create_report(
    db: Database,
    user: Document,
    slug: str,
    payload: TrailReportIn,
    quota: TrustQuota | None = None,
) -> Document:
    """With `quota`, a new account cannot post links and has a stricter daily limit (#119)."""
    conditions, text = _validate(payload)
    if quota is not None:
        quota.check_links(text)
    trail = await get_active_trail_by_slug(db, slug)
    now = m.now()
    # MongoDB stores milliseconds; truncating keeps the response equal to what is stored.
    now = now.replace(microsecond=now.microsecond // 1000 * 1000)
    if quota is not None:
        await quota.check_daily_limit(now)
    await _check_rate(db, user["_id"], now)
    doc: Document = {
        "_id": uuid.uuid4(),
        "trail_id": trail["_id"],
        "author_id": user["_id"],
        "hiked_on": _stored(payload.hiked_on),
        "conditions": conditions,
        "text": text,
        "status": "visible",
        "created_at": now,
    }
    await db[TRAIL_REPORTS].insert_one(doc)
    return doc


async def photo_counts(db: Database, report_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
    """Visible photos whose target is each report."""
    if not report_ids:
        return {}
    cursor = await db[PHOTOS].aggregate(
        [
            {
                "$match": {
                    "target_type": "report",
                    "target_id": {"$in": report_ids},
                    "status": "visible",
                }
            },
            {"$group": {"_id": "$target_id", "n": {"$sum": 1}}},
        ]
    )
    return {row["_id"]: row["n"] async for row in cursor}


async def to_out(db: Database, docs: list[Document]) -> list[TrailReport]:
    if not docs:
        return []
    counts = await photo_counts(db, [d["_id"] for d in docs])
    authors = {
        u["_id"]: u.get("display_name") or ""
        async for u in db[m.USERS].find(
            {"_id": {"$in": [d["author_id"] for d in docs]}}, {"display_name": 1}
        )
    }
    current = today()
    out = []
    for d in docs:
        hiked_on = _day(d["hiked_on"])
        out.append(
            TrailReport(
                id=d["_id"],
                author=AuthorOut(id=d["author_id"], display_name=authors.get(d["author_id"], "")),
                hiked_on=hiked_on,
                conditions=d["conditions"],
                text=d["text"],
                photos_count=counts.get(d["_id"], 0),
                freshness=freshness(hiked_on, current),
                created_at=d["created_at"],
            )
        )
    return out


def _after(cursor: Cursor) -> Document:
    invalid = _field_error("cursor", "invalid", "The request is not valid.")
    try:
        hiked_raw, created_raw = cursor.k
        hiked_on = _stored(date.fromisoformat(str(hiked_raw)))
        created_at = datetime.fromisoformat(str(created_raw))
        last_id = uuid.UUID(cursor.id)
    except (TypeError, ValueError) as exc:
        raise invalid from exc
    return {
        "$or": [
            {"hiked_on": {"$lt": hiked_on}},
            {"hiked_on": hiked_on, "created_at": {"$lt": created_at}},
            {"hiked_on": hiked_on, "created_at": created_at, "_id": {"$lt": last_id}},
        ]
    }


def _cursor_of(doc: Document) -> str:
    key: list[Any] = [_day(doc["hiked_on"]).isoformat(), doc["created_at"].isoformat()]
    return encode_cursor(key, doc["_id"])


async def list_reports(db: Database, slug: str, page: PageParams) -> TrailReportPage:
    """Visible reports of the trail, newest `hiked_on` first."""
    trail = await get_active_trail_by_slug(db, slug)
    query: Document = {"trail_id": trail["_id"], "status": "visible"}
    if page.cursor:
        query.update(_after(page.cursor))
    rows = [
        r
        async for r in db[TRAIL_REPORTS]
        .find(query)
        .sort([("hiked_on", -1), ("created_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
    ]
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    return TrailReportPage(
        items=await to_out(db, rows),
        next_cursor=_cursor_of(rows[-1]) if has_more else None,
    )
