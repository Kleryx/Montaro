"""Parsing of RSS 2.0 and Atom feeds, and the mountain keyword filter.

Only the title, the link, the date and (when the feed offers it) a short plain-text summary are
read. Nothing is interpreted or rewritten.
"""

import html
import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime
from xml.etree.ElementTree import Element

from defusedxml import ElementTree as ET

from montaro_api.core.text import normalize

SUMMARY_MAX = 300
_TAGS = re.compile(r"<[^>]+>")
_SPACES = re.compile(r"\s+")


@dataclass
class FeedItem:
    title: str
    url: str
    published_at: datetime | None = None
    summary: str | None = None
    publisher: str | None = None  # the original site, when an aggregator names it (RSS <source>)
    publisher_url: str | None = None  # its homepage (the `url` of RSS <source>)


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _child(parent: Element, *names: str) -> Element | None:
    return next((c for c in parent if _local(c.tag) in names), None)


def _text(parent: Element, *names: str) -> str | None:
    child = _child(parent, *names)
    value = "".join(child.itertext()).strip() if child is not None else ""
    return value or None


def plain_text(value: str | None) -> str | None:
    """Tags and entities removed, spaces collapsed; `None` when nothing is left."""
    if not value:
        return None
    text = _SPACES.sub(" ", html.unescape(_TAGS.sub(" ", value))).strip()
    return text or None


def short_summary(value: str | None) -> str | None:
    text = plain_text(value)
    if text is None or len(text) <= SUMMARY_MAX:
        return text
    return text[: SUMMARY_MAX - 1].rstrip() + "…"


def parse_date(value: str | None, now: datetime | None = None) -> datetime | None:
    """RFC 822 or ISO 8601 in UTC; `None` when unreadable or more than a day in the future."""
    if not value:
        return None
    value = value.strip()
    try:
        parsed = parsedate_to_datetime(value)
    except (TypeError, ValueError):
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    parsed = (parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)).astimezone(UTC)
    if parsed > (now or datetime.now(UTC)) + timedelta(days=1):
        return None
    return parsed


def safe_url(value: str | None) -> str | None:
    value = (value or "").strip()
    return value if value.lower().startswith(("http://", "https://")) else None


def _atom_link(entry: Element) -> str | None:
    links = [c for c in entry if _local(c.tag) == "link" and c.get("href")]
    for link in links:
        if link.get("rel", "alternate") == "alternate":
            return link.get("href")
    return links[0].get("href") if links else None


def parse_feed(xml: bytes, now: datetime | None = None) -> list[FeedItem]:
    """The items of an RSS 2.0 or Atom document; entries without title or http(s) link are dropped."""
    root = ET.fromstring(xml)
    items: list[FeedItem] = []
    for element in root.iter():
        name = _local(element.tag)
        if name == "item":
            title = plain_text(_text(element, "title"))
            url = safe_url(_text(element, "link") or _text(element, "guid"))
            date = parse_date(_text(element, "pubDate", "date"), now)
            summary = short_summary(_text(element, "description"))
            publisher = plain_text(_text(element, "source"))
            source_tag = _child(element, "source")
            publisher_url = safe_url(source_tag.get("url")) if source_tag is not None else None
        elif name == "entry":
            title = plain_text(_text(element, "title"))
            url = safe_url(_atom_link(element))
            date = parse_date(_text(element, "published", "updated"), now)
            summary = short_summary(_text(element, "summary"))
            publisher = publisher_url = None
        else:
            continue
        if title and url:
            if publisher:
                title, summary = _without_publisher(title, summary, publisher)
            items.append(
                FeedItem(
                    title=title,
                    url=url,
                    published_at=date,
                    summary=summary,
                    publisher=publisher,
                    publisher_url=publisher_url if publisher else None,
                )
            )
    return items


def _without_publisher(title: str, summary: str | None, publisher: str) -> tuple[str, str | None]:
    """Aggregators (Google News) end the title with " - Publisher" and repeat it as summary."""
    suffix = f" - {publisher}"
    if title.endswith(suffix) and len(title) > len(suffix):
        title = title[: -len(suffix)].rstrip()
    if summary and (normalize(summary) or "").startswith(normalize(title) or "\0"):
        summary = None
    return title, summary


def mentions_mountains(item: FeedItem, keywords: frozenset[str]) -> bool:
    """Whether the title or the feed summary contains a keyword as a whole word or phrase."""
    text = f" {normalize(item.title) or ''} {normalize(item.summary) or ''} "
    return any(f" {word} " in text for word in keywords)
