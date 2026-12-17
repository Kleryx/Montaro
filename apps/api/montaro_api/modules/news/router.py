"""GET /api/v1/news: articles from public feeds (news, Salvamont, guides, blogs): title, source, date, link."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.modules.news import service
from montaro_api.modules.news.categories import CATEGORY_IDS
from montaro_api.modules.news.schemas import NewsItemOut, NewsList, NewsSourceOut
from montaro_api.modules.news.sources import SOURCE_TYPES, load_config

router = APIRouter(tags=["news"])


@router.get("/news", response_model=NewsList)
async def list_news(
    db: Annotated[Database, Depends(get_db)],
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    cursor: str | None = None,
    source: Annotated[str | None, Query(max_length=40)] = None,
    type: Annotated[str | None, Query(max_length=20)] = None,
    category: Annotated[str | None, Query(max_length=20)] = None,
) -> NewsList:
    """Newest first. Each item links to the original article; the text is never copied."""
    config = load_config()
    by_id = {s.id: s for s in config.sources}
    if type is not None and type not in SOURCE_TYPES:
        raise AppError("invalid_type", 422, "The source type is not valid.")
    if category is not None and category not in CATEGORY_IDS:
        raise AppError("invalid_category", 422, "The category is not valid.")
    source_ids = [s.id for s in config.sources if s.type == type] if type else None
    known_ids = [s.id for s in config.sources]
    query = service.filter_query(source, source_ids, category, known_ids)
    docs, next_cursor = await service.list_items(db, limit, cursor, query)
    total = total_all = None
    if cursor is None:  # the counts come with the first page only
        total = await service.count_items(db, query)
        filtered = bool(source or type or category)
        total_all = (
            await service.count_items(db, service.filter_query(None, None, None, known_ids))
            if filtered
            else total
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
        sources=[NewsSourceOut(
                id=s.id, name=s.name, url=s.homepage, type=s.type, verified_at=s.verified_at
            ) for s in config.sources],
    )
