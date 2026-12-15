"""POI detail (facts, areas, nearby trails) and the nearby search."""

import math
import re
import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.pois.schemas import (
    NearbyPoi,
    PoiDetail,
    PoiFacts,
    PoiSource,
    PoiTrail,
)
from montaro_api.modules.trails.schemas import AreaRef
from montaro_api.modules.trails.service import (
    OSM_ATTRIBUTION,
    OSM_TYPES,
    summaries,
)

MAX_RADIUS_M = 20_000
DEFAULT_TRAILS_RADIUS_M = 200
MAX_TRAILS_RADIUS_M = 5_000
MAX_NEARBY_TRAILS = 100
EARTH_RADIUS_M = 6_371_008.8
_YES = {"yes", "true", "1"}
_NO = {"no", "false", "0"}
_INTEGER = re.compile(r"^\s*(\d{1,6})\s*$")


def _text(value: Any) -> str | None:
    if isinstance(value, str) and value.strip():
        return value.strip()
    return None


def _first_tag(tags: Document, *keys: str) -> str | None:
    for key in keys:
        found = _text(tags.get(key))
        if found:
            return found
    return None


def _website(tags: Document) -> str | None:
    url = _first_tag(tags, "website", "contact:website")
    # Only web links: never render a `javascript:` or similar value as a link.
    return url if url and re.match(r"^https?://", url, re.IGNORECASE) else None


def _capacity(tags: Document) -> int | None:
    match = _INTEGER.match(str(tags.get("capacity", "")))
    return int(match.group(1)) if match else None


def _drinking_water(tags: Document) -> bool | None:
    value = str(tags.get("drinking_water", "")).strip().lower()
    if value in _YES:
        return True
    if value in _NO:
        return False
    return None


_UIAA_GRADE = re.compile(r"^\d{1,2}[+-]?$")
_ROUTES = re.compile(r"^\s*(\d{1,4})\s*$")


def _uiaa_grade(value: Any) -> str | None:
    text = str(value or "").strip()
    return text if _UIAA_GRADE.match(text) else None


def _climbing_routes(tags: Document) -> int | None:
    match = _ROUTES.match(str(tags.get("climbing:routes", "")))
    return int(match.group(1)) if match else None


def facts_from_tags(tags: Document | None) -> PoiFacts:
    tags = tags or {}
    return PoiFacts(
        opening_hours=_text(tags.get("opening_hours")),
        website=_website(tags),
        phone=_first_tag(tags, "phone", "contact:phone"),
        capacity=_capacity(tags),
        drinking_water=_drinking_water(tags),
        climbing_grade_min=_uiaa_grade(tags.get("climbing:grade:uiaa:min")),
        climbing_grade_max=_uiaa_grade(tags.get("climbing:grade:uiaa:max")),
        climbing_routes=_climbing_routes(tags),
    )


def _rounded(value: Any) -> int | None:
    return round(value) if isinstance(value, (int, float)) else None


def bearing_deg(from_lon: float, from_lat: float, to_lon: float, to_lat: float) -> int:
    """Initial great-circle bearing from the first point to the second, 0-359 from north."""
    phi1, phi2 = math.radians(from_lat), math.radians(to_lat)
    d_lambda = math.radians(to_lon - from_lon)
    y = math.sin(d_lambda) * math.cos(phi2)
    x = math.cos(phi1) * math.sin(phi2) - math.sin(phi1) * math.cos(phi2) * math.cos(d_lambda)
    return round(math.degrees(math.atan2(y, x)) % 360) % 360


async def get_active_poi(db: Database, raw_id: str) -> Document:
    """The POI, or `404 not_found` (unknown, malformed id or retired)."""
    try:
        poi_id = uuid.UUID(raw_id)
    except ValueError as exc:
        raise AppError("not_found", 404, "Place not found.") from exc
    poi: Document | None = await db[m.POIS].find_one({"_id": poi_id, "status": "active"})
    if poi is None:
        raise AppError("not_found", 404, "Place not found.")
    return poi


async def _areas(db: Database, poi: Document) -> list[AreaRef]:
    # The point-in-polygon test is done by MongoDB (2dsphere), the replacement of ST_Contains.
    docs = (
        await db[m.AREAS]
        .find(
            {"status": "active", "geom": {"$geoIntersects": {"$geometry": poi["geom"]}}},
            {"kind": 1, "name": 1},
        )
        .sort([("name_normalized", 1), ("_id", 1)])
        .to_list(None)
    )
    return [AreaRef(id=str(a["_id"]), kind=a["kind"], name=a.get("name")) for a in docs]


async def trails_near_poi(
    db: Database, poi: Document, radius_m: int, locale: str
) -> list[PoiTrail]:
    """Active trails whose line passes within `radius_m` of the place, nearest first.

    The SQL `ST_DWithin(trail.geom, poi.geom, r)` becomes `$geoNear` on the `2dsphere` index of
    `trails.geom`; the distance it returns is to the closest point of the line. `trail_pois` is
    not used: it only links places up to 100 m from a trail, too narrow for a larger radius.
    """
    pipeline: list[Document] = [
        {
            "$geoNear": {
                "near": poi["geom"],
                "distanceField": "_dist",
                # `trails` has two 2dsphere indexes (`geom` and `start_point`): name the line's.
                "key": "geom",
                "maxDistance": radius_m,
                "spherical": True,
                "query": {"status": "active"},
            }
        },
        {"$sort": {"_dist": 1, "_id": 1}},
        {"$limit": MAX_NEARBY_TRAILS},
        # Without the geometry: a long trail's line is hundreds of KB and the summary only needs
        # its bounding box, which `summaries` computes in the database.
        {"$project": {"geom": 0, "tags": 0}},
    ]
    trails = await (await db[m.TRAILS].aggregate(pipeline)).to_list(MAX_NEARBY_TRAILS)
    result = [
        PoiTrail(trail=summary, distance_from_trail_m=round(trail["_dist"]))
        for trail, summary in zip(trails, await summaries(db, trails, locale), strict=True)
    ]
    return sorted(result, key=lambda t: (t.distance_from_trail_m, t.trail.name, t.trail.id))


async def poi_detail(db: Database, poi: Document, locale: str) -> PoiDetail:
    osm_type = OSM_TYPES.get(poi.get("osm_type", "n"), "node")
    url = f"https://www.openstreetmap.org/{osm_type}/{poi['osm_id']}"
    return PoiDetail(
        id=str(poi["_id"]),
        category=poi["category"],
        name=poi.get("name"),
        ele_m=_rounded(poi.get("ele_m")),
        geometry=poi["geom"],
        facts=facts_from_tags(poi.get("tags")),
        areas=await _areas(db, poi),
        trails=await trails_near_poi(db, poi, DEFAULT_TRAILS_RADIUS_M, locale),
        source=PoiSource(osm_type=osm_type, osm_id=poi["osm_id"], osm_url=url),
        attribution=[OSM_ATTRIBUTION],
    )


async def nearby_pois(
    db: Database,
    lon: float,
    lat: float,
    radius_m: int,
    categories: list[str],
    limit: int,
) -> list[NearbyPoi]:
    query: Document = {"status": "active"}
    if categories:
        query["category"] = {"$in": categories}
    pipeline: list[Document] = [
        {
            "$geoNear": {
                "near": {"type": "Point", "coordinates": [lon, lat]},
                "distanceField": "distance_m",
                "maxDistance": radius_m,
                "spherical": True,
                "query": query,
            }
        },
        {"$sort": {"distance_m": 1, "_id": 1}},
        {"$limit": limit},
    ]
    docs = await (await db[m.POIS].aggregate(pipeline)).to_list(limit)
    items = []
    for doc in docs:
        poi_lon, poi_lat = doc["geom"]["coordinates"][:2]
        items.append(
            NearbyPoi(
                id=str(doc["_id"]),
                category=doc["category"],
                name=doc.get("name"),
                ele_m=_rounded(doc.get("ele_m")),
                geometry=doc["geom"],
                distance_m=round(doc["distance_m"]),
                bearing_deg=bearing_deg(lon, lat, poi_lon, poi_lat),
            )
        )
    return items
