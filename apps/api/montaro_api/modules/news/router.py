"""GET /api/v1/news: the latest mountain news from public feeds (title, source, date, link)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query

from montaro_api.core.db import Database, get_db
from montaro_api.modules.news import service
from montaro_api.modules.news.schemas import NewsItemOut, NewsList, NewsSourceOut
from montaro_api.modules.news.sources import load_config

router = APIRouter(tags=["news"])


@router.get("/news", response_model=NewsList)
async def list_news(
    db: Annotated[Database, Depends(get_db)],
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    cursor: str | None = None,
    source: Annotated[str | None, Query(max_length=40)] = None,
) -> NewsList:
    """Newest first. Each item links to the original article; the text is never copied."""
    config = load_config()
    by_id = {s.id: s for s in config.sources}
    docs, next_cursor = await service.list_items(db, limit, cursor, source)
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
                title=doc["title"],
                url=doc["url"],
                summary=doc.get("summary"),
                published_at=doc.get("published_at"),
            )
        )
    return NewsList(
        items=items,
        next_cursor=next_cursor,
        sources=[NewsSourceOut(id=s.id, name=s.name, url=s.homepage) for s in config.sources],
    )
