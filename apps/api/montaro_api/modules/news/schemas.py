"""Response of `GET /api/v1/news`."""

from datetime import datetime

from pydantic import BaseModel


class NewsItemOut(BaseModel):
    id: str
    source_id: str
    source_name: str
    source_url: str
    source_type: str  # news, salvamont, guide or blog
    publisher: str | None  # the original site when the source is an aggregator
    publisher_url: str | None  # its homepage
    title: str
    url: str
    summary: str | None
    category: str | None  # safety, weather, gear, nature, trails, winter, community; null: none
    published_at: datetime | None  # null means unknown


class NewsSourceOut(BaseModel):
    id: str
    name: str
    url: str
    type: str
    verified_at: str | None  # null means the feed was not checked yet


class NewsSiteOut(BaseModel):
    host: str  # the site that wrote the articles, without www (the `site` filter)
    name: str
    count: int
    source_id: str | None  # the configured source with this site; null: reached through an aggregator


class NewsCounts(BaseModel):
    """Articles per filter value, each computed with the other filters applied."""

    types: dict[str, int]
    categories: dict[str, int]
    sites: list[NewsSiteOut]  # most articles first


class NewsList(BaseModel):
    items: list[NewsItemOut]
    next_cursor: str | None
    total: int | None = None  # items matching the filters (first page only)
    total_all: int | None = None  # all items, without filters (first page only)
    counts: NewsCounts | None = None  # first page only
    sources: list[NewsSourceOut]
