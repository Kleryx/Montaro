"""Response of `GET /api/v1/news`."""

from datetime import datetime

from pydantic import BaseModel


class NewsItemOut(BaseModel):
    id: str
    source_id: str
    source_name: str
    source_url: str
    title: str
    url: str
    summary: str | None
    published_at: datetime | None  # null means unknown


class NewsSourceOut(BaseModel):
    id: str
    name: str
    url: str


class NewsList(BaseModel):
    items: list[NewsItemOut]
    next_cursor: str | None
    sources: list[NewsSourceOut]
