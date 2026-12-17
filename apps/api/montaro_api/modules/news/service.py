"""Reading the news items, newest first, with a cursor."""

import re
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
    known_ids: list[str],
    type_ids: list[str] | None = None,
    source_id: str | None = None,
    site: str | None = None,
    category: str | None = None,
    words: list[str] | None = None,
) -> Document:
    """Items of the configured sources, without duplicates, narrowed by the filters.

    `type_ids`: the sources of the chosen type; `site`: the site that wrote the item (host).
    """
    ids = set(known_ids)
    if type_ids is not None:
        ids &= set(type_ids)
    if source_id:
        ids &= {source_id}
    query: Document = {"duplicate_of": None, "source_id": {"$in": sorted(ids)}}
    if site:
        query["site"] = site
    if category:
        query["category"] = category
    if words:  # every word, at the start of a word of the title or summary ("avalan" finds avalanșă)
        query["$and"] = [{"search": {"$regex": rf"\b{re.escape(w)}"}} for w in words]
    return query


async def count_items(db: Database, query: Document) -> int:
    return await db[NEWS_ITEMS].count_documents(query)


async def count_by(db: Database, query: Document, field: str) -> dict[object, int]:
    rows = await (
        await db[NEWS_ITEMS].aggregate(
            [{"$match": query}, {"$group": {"_id": f"${field}", "n": {"$sum": 1}}}]
        )
    ).to_list(None)
    return {row["_id"]: row["n"] for row in rows}


async def sites(db: Database, query: Document) -> list[Document]:
    """The sites of the matching items, most articles first: host, a name and the count."""
    cursor = await db[NEWS_ITEMS].aggregate(
        [
            {"$match": {**query, "site": {"$ne": None}}},
            {"$sort": {"sort_at": -1}},
            {
                "$group": {
                    "_id": "$site",
                    "n": {"$sum": 1},
                    "publisher": {"$first": "$publisher"},
                    "source_id": {"$first": "$source_id"},
                }
            },
            {"$sort": {"n": -1, "_id": 1}},
        ]
    )
    return await cursor.to_list(None)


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
