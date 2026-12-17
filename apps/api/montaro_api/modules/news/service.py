"""Reading the news items, newest first, with a cursor."""

import uuid
from datetime import datetime

from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.news.schema import NEWS_ITEMS


def encode_cursor(doc: Document) -> str:
    return f"{doc['sort_at'].isoformat()}|{doc['_id']}"


def decode_cursor(cursor: str) -> tuple[datetime, uuid.UUID]:
    try:
        when, _, ident = cursor.partition("|")
        return datetime.fromisoformat(when), uuid.UUID(ident)
    except ValueError as error:
        raise AppError("invalid_cursor", 422, "The cursor is not valid.") from error


def filter_query(
    source_id: str | None,
    source_ids: list[str] | None,
    category: str | None,
    known_ids: list[str],
) -> Document:
    """Items of the configured sources, without duplicates, narrowed by the filters."""
    query: Document = {"duplicate_of": None, "source_id": {"$in": known_ids}}
    if source_id and (source_ids is None or source_id in source_ids):
        query["source_id"] = source_id if source_id in known_ids else {"$in": []}
    elif source_ids is not None:  # filtered by type: only the sources of that type
        query["source_id"] = {"$in": [] if source_id else source_ids}
    if category:
        query["category"] = category
    return query


async def count_items(db: Database, query: Document) -> int:
    return await db[NEWS_ITEMS].count_documents(query)


async def list_items(
    db: Database,
    limit: int,
    cursor: str | None,
    query: Document,
) -> tuple[list[Document], str | None]:
    query = dict(query)
    if cursor:
        when, ident = decode_cursor(cursor)
        query["$or"] = [{"sort_at": {"$lt": when}}, {"sort_at": when, "_id": {"$lt": ident}}]
    docs = (
        await db[NEWS_ITEMS]
        .find(query)
        .sort([("sort_at", -1), ("_id", -1)])
        .limit(limit + 1)
        .to_list(None)
    )
    more = len(docs) > limit
    docs = docs[:limit]
    return docs, (encode_cursor(docs[-1]) if more and docs else None)
