"""An approved ascent becomes an ordinary trail; a withdrawn one is hidden again.

The trail is built only from what the ascent already holds: its geometry (start → peak on the
ways of marked trails), its DEM profile, length, ascent and times. The places along it and the
massifs come from the marked trails it follows. It uses `osm_type = "s"` and an `osm_id` derived
from the ascent's id, so the OSM import never retires it (that only touches relations).
"""

import math
import re
import unicodedata
import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.photos.schema import PHOTOS
from montaro_geo.hiking import effort_level

Document = dict[str, Any]

SUMMIT_OSM_TYPE = "s"
TRAIL_POI_MAX_M = 100
#: Photos taken (or of a subject) at most this far from the trail are listed under it too.
PHOTO_MAX_M = 150
PHOTO_TARGETS = ("trail", "poi", "area")
PROFILE_INTERVAL_M = 40
_EARTH_M = 6_371_008.8
_ROMANIAN = str.maketrans("șşțţăâîȘŞȚŢĂÂÎ", "ssttaaiSSTTAAI")
_NON_SLUG = re.compile(r"[^a-z0-9]+")


def _slug(text: str, suffix: int) -> str:
    decomposed = unicodedata.normalize("NFKD", text.translate(_ROMANIAN))
    ascii_only = "".join(c for c in decomposed if not unicodedata.combining(c))
    base = _NON_SLUG.sub("-", ascii_only.lower()).strip("-")[:60].strip("-") or "traseu"
    return f"{base}-{suffix}"


def _osm_id(route_id: uuid.UUID) -> int:
    return int(route_id.hex[:15], 16)


def _peak_label(name: str | None) -> str:
    if not name:
        return "vârf"
    return name if name.lower().startswith(("vf", "vârf", "varf")) else f"Vf. {name}"


def _main_marking(legs: list[Document]) -> Document | None:
    marked = [leg for leg in legs if leg.get("marking")]
    return max(marked, key=lambda leg: leg.get("length_m") or 0)["marking"] if marked else None


def _locate(coords: list[list[float]], lon: float, lat: float) -> tuple[float, float]:
    """`(distance from the line, distance along it)` in metres, on a local flat projection."""
    k = math.cos(math.radians(lat))

    def xy(p: list[float]) -> tuple[float, float]:
        return math.radians(p[0]) * k * _EARTH_M, math.radians(p[1]) * _EARTH_M

    px, py = xy([lon, lat])
    best = (math.inf, 0.0)
    along = 0.0
    for a, b in zip(coords, coords[1:], strict=False):
        ax, ay = xy(a)
        bx, by = xy(b)
        dx, dy = bx - ax, by - ay
        seg = math.hypot(dx, dy)
        t = 0.0 if seg == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (seg * seg)))
        d = math.hypot(px - (ax + t * dx), py - (ay + t * dy))
        if d < best[0]:
            best = (d, along + t * seg)
        along += seg
    return best


async def _trail_pois(db: Database, trail_id: uuid.UUID, route: Document) -> list[Document]:
    leg_ids = [leg["trail_id"] for leg in route.get("legs") or []]
    poi_ids = await db[m.TRAIL_POIS].distinct("poi_id", {"trail_id": {"$in": leg_ids}})
    ids = set(poi_ids)
    if route.get("peak_id"):
        ids.add(route["peak_id"])
    start_poi = (route.get("start") or {}).get("poi_id")
    if start_poi:
        ids.add(start_poi)
    coords = route["geom"]["coordinates"]
    links = []
    async for poi in db[m.POIS].find({"_id": {"$in": list(ids)}, "status": "active"}, {"geom": 1}):
        lon, lat = poi["geom"]["coordinates"][:2]
        distance, along = _locate(coords, lon, lat)
        if distance <= TRAIL_POI_MAX_M:
            links.append(
                {
                    "trail_id": trail_id,
                    "poi_id": poi["_id"],
                    "distance_along_m": round(along),
                    "distance_from_trail_m": round(distance),
                }
            )
    return sorted(links, key=lambda link: link["distance_along_m"])


async def nearby_photos(db: Database, route: Document) -> list[tuple[Document, float]]:
    """Visible photos at most PHOTO_MAX_M from the route, closest to the start first.

    A user's photo has a position only when they agreed to share it, so nothing private is used.
    """
    coords = route["geom"]["coordinates"]
    pad = 0.003  # ~ 250-330 m at Romania's latitudes, more than PHOTO_MAX_M
    lons = [c[0] for c in coords]
    lats = [c[1] for c in coords]
    west, east, south, north = min(lons) - pad, max(lons) + pad, min(lats) - pad, max(lats) + pad
    ring = [[west, south], [east, south], [east, north], [west, north], [west, south]]
    inside = {"$geoWithin": {"$geometry": {"type": "Polygon", "coordinates": [ring]}}}
    query = {
        "status": "visible",
        "target_type": {"$in": list(PHOTO_TARGETS)},
        "$or": [{"location": inside}, {"subject_location": inside}],
    }
    found = []
    async for photo in db[PHOTOS].find(query):
        point = photo.get("subject_location") or photo.get("location")
        if not point:
            continue
        lon, lat = point["coordinates"][:2]
        distance, along = _locate(coords, lon, lat)
        if distance <= PHOTO_MAX_M:
            found.append((along, photo, distance))
    found.sort(key=lambda item: item[0])
    return [(photo, distance) for _, photo, distance in found]


async def _link_photos(db: Database, trail_id: uuid.UUID, route: Document) -> int:
    """Lists the photos near the route under the trail too; they keep their own target."""
    linked = 0
    for photo, distance in await nearby_photos(db, route):
        if photo.get("target_id") == trail_id:
            continue
        await db[PHOTOS].update_one(
            {"_id": photo["_id"]}, {"$pull": {"links": {"type": "trail", "id": trail_id}}}
        )
        link = {"type": "trail", "id": trail_id, "distance_m": round(distance, 1), "via": "summit_route"}
        await db[PHOTOS].update_one({"_id": photo["_id"]}, {"$push": {"links": link}})
        linked += 1
    return linked


def _trail_fields(route: Document) -> Document:
    coords = route["geom"]["coordinates"]
    start = (route.get("start") or {}).get("name") or "Start"
    peak = _peak_label(route.get("peak_name"))
    profile = route.get("profile") or {}
    elevations = [e for e in profile.get("elevations_m") or [] if e is not None]
    ascent = route.get("ascent_m")
    return {
        "name": f"{start} - {peak}",
        "from_name": start,
        "to_name": peak,
        "activity": "hiking",
        "geom": {"type": "MultiLineString", "coordinates": [coords]},
        "start_point": {"type": "Point", "coordinates": coords[0]},
        "end_point": {"type": "Point", "coordinates": coords[-1]},
        "is_loop": False,
        "length_m": int(route.get("length_m") or 0),
        "ascent_m": ascent,
        "descent_m": route.get("descent_m"),
        "duration_s": route.get("duration_s"),
        "duration_reverse_s": route.get("duration_down_s"),
        "effort": effort_level(route.get("duration_s"), ascent),
        "min_ele_m": round(min(elevations)) if elevations else None,
        "max_ele_m": round(max(elevations)) if elevations else None,
        "sac_scale_max": route.get("max_sac"),
        "marking": _main_marking(route.get("legs") or []),
        "direction_confidence": "high",
        "summit_route_id": route["_id"],
        "composed_of": [leg["trail_id"] for leg in route.get("legs") or []],
    }


def _key(coord: list[float]) -> tuple[float, float]:
    return (round(float(coord[0]), 7), round(float(coord[1]), 7))


async def _way_members(db: Database, trail_id: uuid.UUID, route: Document) -> list[Document]:
    """The OSM ways the ascent walks, in order: the route's points are the ways' own nodes."""
    position = {}
    for index, coord in enumerate(route["geom"]["coordinates"]):
        position.setdefault(_key(coord), index)
    leg_ids = [leg["trail_id"] for leg in route.get("legs") or []]
    way_ids = await db[m.TRAIL_WAY_MEMBERS].distinct("way_id", {"trail_id": {"$in": leg_ids}})
    used = []
    async for way in db[m.TRAIL_WAYS].find({"_id": {"$in": way_ids}}, {"geom": 1}):
        geom = way.get("geom") or {}
        if geom.get("type") != "LineString":
            continue
        hits = [position[k] for k in map(_key, geom["coordinates"]) if k in position]
        if len(hits) >= 2:
            used.append((min(hits), way["_id"], hits[0] > hits[-1]))
    return [
        {"trail_id": trail_id, "sequence": n, "way_id": way_id, "role": "", "reversed": reversed_}
        for n, (_, way_id, reversed_) in enumerate(sorted(used))
    ]


async def publish(db: Database, route: Document) -> Document:
    """Creates (or updates and reactivates) the trail of an approved ascent; returns it."""
    fields = _trail_fields(route)
    existing = await db[m.TRAILS].find_one({"summit_route_id": route["_id"]}, {"_id": 1, "slug": 1})
    if existing:
        trail_id = existing["_id"]
        await db[m.TRAILS].update_one(
            {"_id": trail_id}, {"$set": m.touch({**fields, "status": "active"})}
        )
    else:
        osm_id = _osm_id(route["_id"])
        doc = m.new_document(
            m.TRAILS,
            osm_type=SUMMIT_OSM_TYPE,
            osm_id=osm_id,
            slug=_slug(fields["name"], osm_id % 10_000_000),
            tags={},
            **fields,
        )
        await db[m.TRAILS].insert_one(doc)
        trail_id = doc["_id"]

    profile = route.get("profile") or {}
    if profile.get("distances_m"):
        await db[m.TRAIL_PROFILES].replace_one(
            {"_id": trail_id},
            {
                "_id": trail_id,
                "sample_interval_m": PROFILE_INTERVAL_M,
                "distances_m": profile["distances_m"],
                "elevations_m": profile["elevations_m"],
                "parts": [{"start_index": 0, "end_index": len(profile["distances_m"]) - 1}],
                "dem_source": "summit_route",
                "computed_at": m.now(),
            },
            upsert=True,
        )

    # The ways put the trail on the map (the `trails` tiles are built from them).
    await db[m.TRAIL_WAY_MEMBERS].delete_many({"trail_id": trail_id})
    if members := await _way_members(db, trail_id, route):
        await db[m.TRAIL_WAY_MEMBERS].insert_many(members)

    await db[m.TRAIL_POIS].delete_many({"trail_id": trail_id})
    if links := await _trail_pois(db, trail_id, route):
        await db[m.TRAIL_POIS].insert_many(links)

    leg_ids = [leg["trail_id"] for leg in route.get("legs") or []]
    areas = await db[m.TRAIL_AREAS].distinct("area_id", {"trail_id": {"$in": leg_ids}})
    await db[m.TRAIL_AREAS].delete_many({"trail_id": trail_id})
    if areas:
        await db[m.TRAIL_AREAS].insert_many([{"trail_id": trail_id, "area_id": a} for a in areas])

    await _link_photos(db, trail_id, route)

    return await db[m.TRAILS].find_one({"_id": trail_id}, {"_id": 1, "slug": 1})


async def unpublish(db: Database, route_id: uuid.UUID) -> None:
    """Hides the trail of an ascent that is no longer approved (nothing is deleted)."""
    await db[m.TRAILS].update_many(
        {"summit_route_id": route_id, "status": "active"},
        {"$set": m.touch({"status": "hidden"})},
    )
