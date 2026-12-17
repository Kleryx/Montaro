"""The configured news sources (`sources.json`): name, homepage link and RSS/Atom feed URLs.

A source has `feed_url`, or `feed_urls` when it is read through several feeds (the searches of
Google News); the items of all its feeds are merged.
"""

import json
from dataclasses import dataclass
from functools import lru_cache
import re
from pathlib import Path
from urllib.parse import urlparse

SOURCE_TYPES = ("news", "salvamont", "guide", "blog")
CONFIG_PATH = Path(__file__).with_name("sources.json")


#: prefixes of the same site's other editions: m.digi24.ro is digi24.ro
_EDITION = re.compile(r"^(?:www|m|mobile|amp)\.(?=[^.]+\.[^.]+)")


def host_of(url: str) -> str:
    """The host of a link, lower case, without `www.`/`m.`/`mobile.`/`amp.`: the key of a site."""
    return _EDITION.sub("", (urlparse(url).hostname or "").lower())


@dataclass(frozen=True)
class NewsSource:
    id: str
    name: str
    homepage: str
    feed_urls: tuple[str, ...]
    filter: bool  # general feed: keep only items that mention the mountains
    type: str = "news"  # one of SOURCE_TYPES
    verified_at: str | None = None  # ISO date of the manual check of the feed; None: unverified
    # sites an aggregator points to that are left out (host without www, e.g. "vietnam.vn")
    blocked_publishers: frozenset[str] = frozenset()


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
            feed_urls=tuple(s["feed_urls"]) if "feed_urls" in s else (s["feed_url"],),
            filter=bool(s.get("filter", False)),
            type=_source_type(s),
            verified_at=s.get("verified_at"),
            blocked_publishers=frozenset(s.get("blocked_publishers", ())),
        )
        for s in data["sources"]
    )
    return NewsConfig(sources=sources, keywords=frozenset(data["keywords"]))
