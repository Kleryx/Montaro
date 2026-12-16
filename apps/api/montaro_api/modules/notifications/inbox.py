"""The in-site inbox (`inbox` collection): list, unread count, mark as read, delete.

`service.notify` writes the rows; this module reads them. A row holds a title and a body in both
languages, a link inside the site and never the text of a private message."""

import uuid
from datetime import UTC, datetime

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.notifications.schema import INBOX
from montaro_api.modules.notifications.schemas import InboxItem, InboxPage

PAGE_SIZE = 20
MAX_PAGE_SIZE = 50
_ZERO = uuid.UUID(int=0)


def _ms(value: datetime) -> int:
    return int(value.replace(tzinfo=value.tzinfo or UTC).timestamp() * 1000)


def event_id(row: Document) -> str:
    return f"{_ms(row['created_at'])}:{row['_id']}"


def parse_cursor(raw: str | None) -> tuple[datetime, uuid.UUID] | None:
    """`<milliseconds>:<id>`; anything else is ignored, so a bad value starts from the top."""
    if not raw:
        return None
    try:
        millis, _, ident = raw.partition(":")
        return datetime.fromtimestamp(int(millis) / 1000, UTC), uuid.UUID(ident)
    except (ValueError, OverflowError, OSError):
        return None


def _item(row: Document) -> InboxItem:
    return InboxItem(
        id=row["_id"],
        kind=row["kind"],
        category=row["category"],
        title=row["title"],
        body=row["body"],
        url=row["url"],
        count=row.get("count", 1),
        created_at=row["created_at"],
        read_at=row.get("read_at"),
    )


async def list_inbox(
    db: Database,
    user_id: uuid.UUID,
    *,
    unread: bool = False,
    cursor: str | None = None,
    limit: int = PAGE_SIZE,
) -> InboxPage:
    limit = max(1, min(limit, MAX_PAGE_SIZE))
    query: Document = {"user_id": user_id}
    if unread:
        query["read_at"] = None
    after = parse_cursor(cursor)
    if after is not None:
        when, ident = after
        query["$or"] = [{"created_at": {"$lt": when}}, {"created_at": when, "_id": {"$lt": ident}}]
    rows = [
        r
        async for r in db[INBOX].find(query).sort([("created_at", -1), ("_id", -1)]).limit(limit + 1)
    ]
    more = len(rows) > limit
    rows = rows[:limit]
    return InboxPage(
        items=[_item(r) for r in rows], next_cursor=event_id(rows[-1]) if more and rows else None
    )


async def unread_count(db: Database, user_id: uuid.UUID) -> int:
    return await db[INBOX].count_documents({"user_id": user_id, "read_at": None})


async def mark_read(db: Database, user_id: uuid.UUID, notification_id: uuid.UUID) -> None:
    """Idempotent: an already read row keeps its first `read_at`."""
    row = await db[INBOX].find_one({"_id": notification_id, "user_id": user_id}, {"_id": 1})
    if row is None:
        raise _not_found()
    await db[INBOX].update_one(
        {"_id": notification_id, "user_id": user_id, "read_at": None}, {"$set": {"read_at": m.now()}}
    )


async def mark_all_read(db: Database, user_id: uuid.UUID) -> int:
    done = await db[INBOX].update_many(
        {"user_id": user_id, "read_at": None}, {"$set": {"read_at": m.now()}}
    )
    return done.modified_count


async def delete(db: Database, user_id: uuid.UUID, notification_id: uuid.UUID) -> None:
    removed = await db[INBOX].delete_one({"_id": notification_id, "user_id": user_id})
    if removed.deleted_count == 0:
        raise _not_found()


async def changed_since(
    db: Database, user_id: uuid.UUID, since: tuple[datetime, uuid.UUID]
) -> list[Document]:
    """Rows created or refreshed (a grouped row moves forward) after `since`, oldest first."""
    when, ident = since
    query = {
        "user_id": user_id,
        "$or": [{"created_at": {"$gt": when}}, {"created_at": when, "_id": {"$gt": ident}}],
    }
    return [
        r
        async for r in db[INBOX]
        .find(query, {"_id": 1, "created_at": 1})
        .sort([("created_at", 1), ("_id", 1)])
        .limit(100)
    ]


def _not_found() -> AppError:
    return AppError("not_found", 404, "Notification not found.")
