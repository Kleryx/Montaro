"""GET /api/v1/news: articles from public feeds (news, Salvamont, blogs): title, source, date, link."""

import asyncio
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.modules.news import service
from montaro_api.modules.news.categories import CATEGORY_IDS, search_words
from montaro_api.modules.news.schemas import (
    NewsCounts,
    NewsItemOut,
    NewsList,
    NewsSiteOut,
    NewsSourceOut,
)
from montaro_api.modules.news.sources import SOURCE_TYPES, load_config

router = APIRouter(tags=["news"])


@router.get("/news", response_model=NewsList)
async def list_news(
    db: Annotated[Database, Depends(get_db)],
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    cursor: str | None = None,
    source: Annotated[str | None, Query(max_length=40)] = None,
    site: Annotated[str | None, Query(max_length=100)] = None,
    type: Annotated[str | None, Query(max_length=20)] = None,
    category: Annotated[str | None, Query(max_length=20)] = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
) -> NewsList:
    """Newest first. Each item links to the original article; the text is never copied.

    `site` keeps the articles written by one site (host), whichever source brought them. The
    first page also carries the counts: per type, per topic and per site, each one computed
    with the other filters applied, so a filter never promises articles that are not there.
    """
    config = load_config()
    by_id = {s.id: s for s in config.sources}
    if type is not None and type not in SOURCE_TYPES:
        raise AppError("invalid_type", 422, "The source type is not valid.")
    if category is not None and category not in CATEGORY_IDS:
        raise AppError("invalid_category", 422, "The category is not valid.")
    known_ids = [s.id for s in config.sources]
    type_ids = [s.id for s in config.sources if s.type == type] if type else None
    site = site.lower().removeprefix("www.") if site else None
    words = search_words(q) if q else []
    query = service.filter_query(known_ids, type_ids, source, site, category, words)
    docs, next_cursor = await service.list_items(db, limit, cursor, query)
    counts: NewsCounts | None = None
    total = total_all = None
    if cursor is None:  # the counts come with the first page only
        # the counts run together: five small queries, one round trip of waiting
        total, total_all, per_source, per_category, site_rows = await asyncio.gather(
            service.count_items(db, query),
            service.count_items(db, service.filter_query(known_ids)),
            service.count_by(
                db,
                service.filter_query(known_ids, None, source, site, category, words),
                "source_id",
            ),
            service.count_by(
                db,
                service.filter_query(known_ids, type_ids, source, site, None, words),
                "category",
            ),
            service.sites(
                db, service.filter_query(known_ids, type_ids, source, None, category, words)
            ),
        )
        per_type = dict.fromkeys(SOURCE_TYPES, 0)
        for source_id, n in per_source.items():
            if (src := by_id.get(str(source_id))) is not None:
                per_type[src.type] += n
        counts = NewsCounts(
            types=per_type,
            categories={c: per_category.get(c, 0) for c in CATEGORY_IDS},
            sites=[
                NewsSiteOut(
                    host=row["_id"],
                    name=row.get("publisher")
                    or (by_id[row["source_id"]].name if row["source_id"] in by_id else row["_id"]),
                    count=row["n"],
                    source_id=None if row.get("publisher") else row["source_id"],
                )
                for row in site_rows
            ],
        )
    items = []
    for doc in docs:
        src = by_id.get(doc["source_id"])
        if src is None:  # a source removed from the configuration is no longer shown
            continue
        items.append(
            NewsItemOut(
                id=str(doc["_id"]),
                source_id=src.id,
                source_name=src.name,
                source_url=src.homepage,
                source_type=src.type,
                publisher=doc.get("publisher"),
                publisher_url=doc.get("publisher_url"),
                title=doc["title"],
                url=doc["url"],
                summary=doc.get("summary"),
                category=doc.get("category"),
                published_at=doc.get("published_at"),
            )
        )
    return NewsList(
        items=items,
        next_cursor=next_cursor,
        total=total,
        total_all=total_all,
        counts=counts,
        sources=[
            NewsSourceOut(
                id=s.id, name=s.name, url=s.homepage, type=s.type, verified_at=s.verified_at
            )
            for s in config.sources
        ],
    )
