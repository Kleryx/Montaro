"""Feed synchronisation and the active warnings of a trail."""

import logging
import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.text import normalize
from montaro_api.modules.weather_warnings.feed import ParsedAlert, parse_document
from montaro_api.modules.weather_warnings.schema import WEATHER_WARNING_FEED, WEATHER_WARNINGS

log = logging.getLogger(__name__)

TIMEOUT = httpx.Timeout(20.0)
MAX_LINKS = 300
KEEP_EXPIRED = timedelta(days=7)
FEED_ID = "meteoalarm"
SOURCE = "ANM prin MeteoAlarm"
_PREFIX = re.compile(r"^(?:judetul|judet|jud|county|romania)\s+")
_SPLIT = re.compile(r"[,;/]")


def _segments(area_desc: str) -> list[str]:
    result = []
    for part in _SPLIT.split(area_desc):
        name = normalize(part) or ""
        name = _PREFIX.sub("", name).strip()
        if name:
            result.append(name)
    return result


async def county_index(db: Database) -> dict[str, uuid.UUID]:
    """Normalised county name -> area id."""
    cursor = db[m.AREAS].find({"kind": "county"}, {"name_normalized": 1, "name": 1})
    return {
        _PREFIX.sub("", (a.get("name_normalized") or normalize(a.get("name")) or "")).strip(): a[
            "_id"
        ]
        async for a in cursor
    }


def match_areas(area_descs: list[str], counties: dict[str, uuid.UUID]) -> list[uuid.UUID]:
    found: dict[uuid.UUID, None] = {}
    for desc in area_descs:
        for name in _segments(desc):
            if name in counties:
                found[counties[name]] = None
    return list(found)


def _pick(texts: dict[str, str], lang: str) -> str | None:
    return texts.get(lang)


def to_document(alert: ParsedAlert, area_ids: list[uuid.UUID], now: datetime) -> Document:
    fallback = next(iter(alert.event.values()), "")
    return {
        "identifier": alert.identifier,
        "event": _pick(alert.event, "en") or fallback,
        "event_ro": _pick(alert.event, "ro"),
        "event_en": _pick(alert.event, "en"),
        "level": alert.level,
        "onset": alert.onset,
        "expires": alert.expires,
        "description_ro": _pick(alert.description, "ro"),
        "description_en": _pick(alert.description, "en"),
        "area_desc": "; ".join(alert.area_descs) or None,
        "url": alert.url,
        "area_ids": area_ids,
        "fetched_at": now,
    }


async def sync_feed(db: Database, client: httpx.AsyncClient, url: str) -> dict[str, Any]:
    """Reads the feed once (conditional on the stored `ETag`) and upserts its warnings."""
    state = await db[WEATHER_WARNING_FEED].find_one({"_id": FEED_ID}) or {}
    headers = {"If-None-Match": state["etag"]} if state.get("etag") else {}
    response = await client.get(url, headers=headers)
    if response.status_code == 304:
        return {"status": "not_modified"}
    response.raise_for_status()

    alerts, links = parse_document(response.content)
    for link in links[:MAX_LINKS]:
        linked = await client.get(link)
        linked.raise_for_status()
        more, _ = parse_document(linked.content)
        alerts.extend(more)

    now = datetime.now(UTC)
    counties = await county_index(db)
    unmatched = 0
    for alert in alerts:
        area_ids = match_areas(alert.area_descs, counties)
        if not area_ids:
            unmatched += 1
            log.warning(
                "weather warning %s matches no county: %s", alert.identifier, alert.area_descs
            )
        doc = to_document(alert, area_ids, now)
        key = doc.pop("identifier")
        await db[WEATHER_WARNINGS].update_one(
            {"identifier": key},
            {"$set": doc, "$setOnInsert": {"_id": uuid.uuid4(), "identifier": key}},
            upsert=True,
        )
    await db[WEATHER_WARNINGS].delete_many({"expires": {"$lt": now - KEEP_EXPIRED}})
    await db[WEATHER_WARNING_FEED].update_one(
        {"_id": FEED_ID},
        {"$set": {"etag": response.headers.get("etag"), "fetched_at": now}},
        upsert=True,
    )
    return {"status": "updated", "alerts": len(alerts), "unmatched": unmatched}


async def active_for_trail(db: Database, trail_id: uuid.UUID, now: datetime) -> list[Document]:
    """Warnings in force now for the counties the trail crosses."""
    link_ids = await db[m.TRAIL_AREAS].distinct("area_id", {"trail_id": trail_id})
    if not link_ids:
        return []
    county_ids = await db[m.AREAS].distinct("_id", {"_id": {"$in": link_ids}, "kind": "county"})
    if not county_ids:
        return []
    query = {
        "area_ids": {"$in": county_ids},
        "expires": {"$gt": now},
        "$or": [{"onset": None}, {"onset": {"$lte": now}}],
    }
    order = {"red": 0, "orange": 1, "yellow": 2}
    docs = await db[WEATHER_WARNINGS].find(query).to_list(None)
    return sorted(docs, key=lambda d: (order[d["level"]], d.get("onset") or now))
