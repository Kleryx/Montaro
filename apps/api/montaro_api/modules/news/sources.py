"""The configured news sources (`sources.json`): name, homepage link and RSS/Atom feed URL."""

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

CONFIG_PATH = Path(__file__).with_name("sources.json")


@dataclass(frozen=True)
class NewsSource:
    id: str
    name: str
    homepage: str
    feed_url: str
    filter: bool  # general feed: keep only items that mention the mountains


@dataclass(frozen=True)
class NewsConfig:
    sources: tuple[NewsSource, ...]
    keywords: frozenset[str]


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
        )
        for s in data["sources"]
    )
    return NewsConfig(sources=sources, keywords=frozenset(data["keywords"]))
