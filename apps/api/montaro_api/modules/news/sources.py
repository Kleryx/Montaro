"""The configured news sources (`sources.json`): name, homepage link and RSS/Atom feed URL."""

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

SOURCE_TYPES = ("news", "salvamont", "guide", "blog")
CONFIG_PATH = Path(__file__).with_name("sources.json")


@dataclass(frozen=True)
class NewsSource:
    id: str
    name: str
    homepage: str
    feed_url: str
    filter: bool  # general feed: keep only items that mention the mountains
    type: str = "news"  # one of SOURCE_TYPES
    verified_at: str | None = None  # ISO date of the manual check of the feed; None: unverified


@dataclass(frozen=True)
class NewsConfig:
    sources: tuple[NewsSource, ...]
    keywords: frozenset[str]


def _source_type(raw: dict[str, object]) -> str:
    value = raw.get("type", "news")
    if value not in SOURCE_TYPES:
        raise ValueError(f"Unknown source type {value!r} for {raw.get('id')!r}")
    return str(value)


@lru_cache
def load_config() -> NewsConfig:
    data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    sources = tuple(
        NewsSource(
            id=s["id"],
            name=s["name"],
            homepage=s["homepage"],
            feed_url=s["feed_url"],
            filter=bool(s.get("filter", False)),
            type=_source_type(s),
            verified_at=s.get("verified_at"),
        )
        for s in data["sources"]
    )
    return NewsConfig(sources=sources, keywords=frozenset(data["keywords"]))
