"""Finds trails similar to a given one and ranks them.

Only geometry-derived numbers are used (start distance, length, ascent). Popularity and reviews
never take part in the ranking.
"""

import math
from typing import Any

from redis.asyncio import Redis
from redis.exceptions import RedisError

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.similar_trails.schemas import SimilarTrails
from montaro_api.modules.trails.service import summaries

MAX_ITEMS = 6
MAX_DISTANCE_M = 25_000
LENGTH_TOLERANCE = 0.30
ASCENT_TOLERANCE = 0.40
DISTANCE_WEIGHT = 0.6
LENGTH_WEIGHT = 0.4
CACHE_TTL_S = 24 * 60 * 60
EARTH_RADIUS_M = 6_371_008.8
# MongoDB measures `$centerSphere` on a slightly larger sphere: widen it, then filter exactly.
MONGO_RADIUS_M = 6_378_137.0
QUERY_MARGIN = 1.01


def cache_key(trail_id: Any, locale: str) -> str:
    return f"similar_trails:{trail_id}:{locale}"


def haversine_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Great-circle distance in metres between two (lon, lat) points."""
    lon1, lat1, lon2, lat2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * (
        math.sin((lon2 - lon1) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(h)))


def score(distance_m: float, length_delta_m: float, length_m: float) -> float:
    """0.6 x (1 - distance / 25 km) + 0.4 x (1 - |length delta| / length)."""
    return DISTANCE_WEIGHT * (1 - distance_m / MAX_DISTANCE_M) + LENGTH_WEIGHT * (
        1 - abs(length_delta_m) / length_m
    )


def _start(trail: Document) -> tuple[float, float] | None:
    point = trail.get("start_point")
    if not point or point.get("type") != "Point":
        return None
    lon, lat = point["coordinates"][:2]
    return float(lon), float(lat)


def candidate_query(trail: Document, start: tuple[float, float]) -> Document:
    """Same activity, active, near the start, comparable length and (when known) ascent.

    The trail itself, its parent, the other stages of its parent and its own stages are left
    out. A candidate with an unknown ascent is left out when the ascent of the trail is known.
    """
    length = trail["length_m"]
    query: Document = {
        "status": "active",
        "activity": trail["activity"],
        "length_m": {
            "$gte": length * (1 - LENGTH_TOLERANCE),
            "$lte": length * (1 + LENGTH_TOLERANCE),
        },
        "start_point": {
            "$geoWithin": {
                "$centerSphere": [
                    [start[0], start[1]],
                    MAX_DISTANCE_M * QUERY_MARGIN / MONGO_RADIUS_M,
                ]
            }
        },
    }
    excluded_ids = [trail["_id"]]
    excluded_parents = [trail["_id"]]
    if trail.get("parent_id"):
        excluded_ids.append(trail["parent_id"])
        excluded_parents.append(trail["parent_id"])
    query["_id"] = {"$nin": excluded_ids}
    query["parent_id"] = {"$nin": excluded_parents}
    ascent = trail.get("ascent_m")
    if ascent is not None:
        query["ascent_m"] = {
            "$gte": ascent * (1 - ASCENT_TOLERANCE),
            "$lte": ascent * (1 + ASCENT_TOLERANCE),
        }
    return query


async def rank_similar(db: Database, trail: Document) -> list[Document]:
    """Up to six trails, best score first (ties broken by slug)."""
    start = _start(trail)
    length = trail.get("length_m")
    if start is None or not length:
        return []
    found = (
        await db[m.TRAILS]
        .find(candidate_query(trail, start), {"start_point": 1, "length_m": 1, "slug": 1})
        .to_list(None)
    )
    ranked: list[tuple[float, str, Any]] = []
    for doc in found:
        other = _start(doc)
        if other is None:
            continue
        distance = haversine_m(start, other)
        if distance > MAX_DISTANCE_M:
            continue
        ranked.append((score(distance, doc["length_m"] - length, length), doc["slug"], doc["_id"]))
    ranked.sort(key=lambda r: (-r[0], r[1]))
    ids = [r[2] for r in ranked[:MAX_ITEMS]]
    if not ids:
        return []
    docs = {d["_id"]: d for d in await db[m.TRAILS].find({"_id": {"$in": ids}}).to_list(None)}
    return [docs[i] for i in ids if i in docs]


async def similar_trails(db: Database, redis: Redis, trail: Document, locale: str) -> SimilarTrails:
    """The response, from the 24 h Redis cache when it is there. A Redis outage only costs speed."""
    key = cache_key(trail["_id"], locale)
    try:
        cached = await redis.get(key)
    except RedisError:
        cached = None
    if cached:
        return SimilarTrails.model_validate_json(cached)
    docs = await rank_similar(db, trail)
    result = SimilarTrails(items=await summaries(db, docs, locale))
    try:
        await redis.set(key, result.model_dump_json(), ex=CACHE_TTL_S)
    except RedisError:
        pass
    return result
