"""What we look photos for, where we search for them and how a found photo is tied to a target.

Search is done around points (the APIs search by circle). The exact link between a photo and a
trail, a place or an area is decided afterwards by MongoDB (`$geoNear`, `$geoIntersects`) from the
real coordinates of the photo; a photo that matches nothing is dropped, never guessed.
"""

import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from math import asin, cos, radians, sin, sqrt
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.text import normalize
from pymongo.database import Database
from shapely.geometry import Point, shape
from shapely.prepared import prep

from montaro_pipelines.photos.sources import GENERIC_WORDS, NameTarget

Document = dict[str, Any]

TRAIL_MAX_DISTANCE_M = 300
TRAIL_SAMPLE_STEP_M = 2000
# Circle that covers a 300 m band around the line from samples 2 km apart: sqrt(1000² + 300²).
TRAIL_QUERY_RADIUS_M = 1100
AREA_KINDS = ("protected_area", "massif")
AREA_GRID_STEP_M = 7000
AREA_QUERY_RADIUS_M = 5000
MAX_AREA_QUERIES = 500

# Radius (m) around a place in which a photo counts as a photo of it; by OSM category.
POI_RADIUS_M: dict[str, int] = {
    "peak": 1000,
    "saddle": 500,
    "lake": 600,
    "waterfall": 400,
    "cave_entrance": 300,
    "alpine_hut": 400,
    "wilderness_hut": 400,
    "shelter": 300,
    "viewpoint": 500,
}
EARTH_M = 6_371_000.0


@dataclass(frozen=True)
class Query:
    lon: float
    lat: float
    radius_m: int


@dataclass(frozen=True)
class Link:
    type: str  # "trail" | "poi" | "area"
    id: uuid.UUID
    distance_m: float
    via: str  # "line" | "point" | "inside" | "name" (found by the name of the place or area)
    label: str  # category (poi), kind (area) or "trail"; only used in reports


@dataclass(frozen=True)
class Scope:
    """All of Romania, or the areas named by `--area` and everything inside them."""

    areas: tuple[Document, ...] = ()

    def filter(self, field: str) -> Document:
        if not self.areas:
            return {}
        geoms = [{field: {"$geoIntersects": {"$geometry": a["geom"]}}} for a in self.areas]
        return geoms[0] if len(geoms) == 1 else {"$or": geoms}

    def poi_filter(self) -> Document:
        if not self.areas:
            return {}
        within = [{"geom": {"$geoWithin": {"$geometry": a["geom"]}}} for a in self.areas]
        return within[0] if len(within) == 1 else {"$or": within}


class AreaNotFoundError(LookupError):
    pass


def find_scope(db: Database[Document], area_name: str | None) -> Scope:
    if not area_name:
        return Scope()
    query: Document = {
        "name_normalized": normalize(area_name),
        "kind": {"$in": AREA_KINDS},
        "status": "active",
    }
    found = list(db[m.AREAS].find(query))
    if not found:
        raise AreaNotFoundError(f"Zona „{area_name}” nu există între ariile protejate și masive.")
    return Scope(tuple(found))


def trails(db: Database[Document], scope: Scope) -> Iterator[Document]:
    query: Document = {"status": "active", **scope.filter("geom")}
    return db[m.TRAILS].find(query, {"geom": 1})


def pois(db: Database[Document], scope: Scope) -> Iterator[Document]:
    query: Document = {
        "status": "active",
        "category": {"$in": list(POI_RADIUS_M)},
        **scope.poi_filter(),
    }
    return db[m.POIS].find(query, {"geom": 1, "category": 1})


def areas(db: Database[Document], scope: Scope) -> Iterator[Document]:
    query: Document = {"status": "active", "kind": {"$in": AREA_KINDS}, **scope.filter("geom")}
    return db[m.AREAS].find(query, {"geom": 1, "name": 1, "kind": 1})


# Places searched by name (sources without coordinates), in this order: the best known first,
# so a run cut short by a daily limit has spent its requests where photos are most likely.
NAME_POI_CATEGORIES = (
    "alpine_hut", "wilderness_hut", "waterfall", "lake", "cave_entrance", "saddle", "peak",
)  # fmt: skip


# The word that says what a place is, added when its name lacks one: OSM names a peak „Omu”, but
# photos call it „Vârful Omu”, and „Omu” alone matches far too much.
NAME_PREFIX = {
    "peak": "Vârful", "saddle": "Șaua", "lake": "Lacul", "waterfall": "Cascada",
    "cave_entrance": "Peștera", "alpine_hut": "Cabana", "wilderness_hut": "Refugiul",
}  # fmt: skip


def searched_name(name: str, category: str) -> str:
    """The name as photos write it: with „Vârful”, „Lacul”… in front when OSM left it out."""
    words = (normalize(name) or "").split()
    if any(w in GENERIC_WORDS for w in words) or category not in NAME_PREFIX:
        return name
    return f"{NAME_PREFIX[category]} {name}"


# Copies of a place closer than this are the same place (OSM often maps a hut twice).
SAME_PLACE_M = 5000


def name_targets(db: Database[Document], scope: Scope) -> list[NameTarget]:
    """Areas, then named places by category (peaks highest first), for name sources.

    A name is searched once. A name that several distant places share in Romania (for example
    „Vârful Mare” or „Grota”) is left out: a photo found by it could be of any of them.
    """
    out: list[NameTarget] = []
    for area in db[m.AREAS].find(
        {"status": "active", "kind": {"$in": AREA_KINDS}, **scope.filter("geom")},
        {"name": 1, "kind": 1},
    ):
        if area.get("name"):
            out.append(NameTarget("area", area["_id"], area["name"], area["kind"]))
    everywhere: dict[str, list[tuple[float, float]]] = {}
    for row in db[m.POIS].find(
        {"status": "active", "category": {"$in": list(NAME_POI_CATEGORIES)},
         "name_normalized": {"$nin": [None, ""]}},
        {"name_normalized": 1, "geom": 1},
    ):  # fmt: skip
        everywhere.setdefault(row["name_normalized"], []).append(tuple(row["geom"]["coordinates"]))

    def unique(name: str) -> bool:
        points = everywhere.get(name, [])
        return all(_haversine_m(points[0], p) <= SAME_PLACE_M for p in points[1:])

    seen: set[str] = set()
    for category in NAME_POI_CATEGORIES:
        rows = db[m.POIS].find(
            {
                "status": "active",
                "category": category,
                "name": {"$nin": [None, ""]},
                **scope.poi_filter(),
            },
            {"name": 1, "name_normalized": 1, "ele_m": 1},
        )
        for r in sorted(rows, key=lambda r: -(r.get("ele_m") or 0)):
            key = r.get("name_normalized") or ""
            if not key or key in seen or not unique(key):
                continue
            seen.add(key)
            out.append(NameTarget("poi", r["_id"], searched_name(r["name"], category), category))
    return out


# --- query points ------------------------------------------------------------------------------


def _haversine_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lat2 = radians(a[1]), radians(b[1])
    h = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin(radians(b[0] - a[0]) / 2) ** 2
    return 2 * EARTH_M * asin(sqrt(h))


def sample_line(line: list[list[float]], step_m: float) -> Iterator[tuple[float, float]]:
    """Points along a line [lon, lat], the first one, then one every `step_m`, and the last."""
    if not line:
        return
    previous = (line[0][0], line[0][1])
    yield previous
    carried = 0.0  # distance walked since the last emitted point
    for lon, lat in line[1:]:
        current = (lon, lat)
        length = _haversine_m(previous, current)
        position = step_m - carried
        while length > 0 and position <= length:
            t = position / length
            yield (
                previous[0] + (current[0] - previous[0]) * t,
                previous[1] + (current[1] - previous[1]) * t,
            )
            position += step_m
        carried = (carried + length) % step_m if length else carried
        previous = current
    if carried > 0:
        yield previous


def trail_queries(trail: Document, max_radius_m: int) -> Iterator[Query]:
    # A source that cannot search a circle as wide as we need gets a closer spacing.
    radius = min(TRAIL_QUERY_RADIUS_M, max_radius_m)
    step = TRAIL_SAMPLE_STEP_M * radius / TRAIL_QUERY_RADIUS_M
    for line in trail["geom"]["coordinates"]:
        for lon, lat in sample_line(line, step):
            yield Query(lon, lat, radius)


def poi_query(poi: Document, max_radius_m: int) -> Query:
    lon, lat = poi["geom"]["coordinates"]
    return Query(lon, lat, min(POI_RADIUS_M[poi["category"]], max_radius_m))


def area_queries(area: Document, max_radius_m: int) -> tuple[list[Query], bool]:
    """A grid of circles over the area; the flag says the grid was cut at MAX_AREA_QUERIES."""
    radius = min(AREA_QUERY_RADIUS_M, max_radius_m)
    step_m = AREA_GRID_STEP_M * radius / AREA_QUERY_RADIUS_M
    polygon = shape(area["geom"]).simplify(0.002)
    min_lon, min_lat, max_lon, max_lat = polygon.bounds
    mid_lat = (min_lat + max_lat) / 2
    dlat = step_m / 111_320
    dlon = step_m / (111_320 * cos(radians(mid_lat)))
    reach = prep(polygon.buffer(radius / 111_320 / cos(radians(mid_lat))))
    queries: list[Query] = []
    lat = min_lat
    while lat <= max_lat + dlat:
        lon = min_lon
        while lon <= max_lon + dlon:
            if reach.contains(Point(lon, lat)):
                queries.append(Query(lon, lat, radius))
            lon += dlon
        lat += dlat
    return queries[:MAX_AREA_QUERIES], len(queries) > MAX_AREA_QUERIES


# --- linking a photo to targets ----------------------------------------------------------------


def find_links(db: Database[Document], lon: float, lat: float) -> list[Link]:
    """The trails (within 300 m of the line), places (within their radius) and areas of a point."""
    point = {"type": "Point", "coordinates": [lon, lat]}
    links: list[Link] = []
    for row in db[m.TRAILS].aggregate(
        [
            {
                "$geoNear": {
                    "near": point, "key": "geom", "distanceField": "distance_m",
                    "maxDistance": TRAIL_MAX_DISTANCE_M, "spherical": True,
                    "query": {"status": "active"},
                }
            },
            {"$project": {"distance_m": 1}},
        ]
    ):  # fmt: skip
        links.append(Link("trail", row["_id"], row["distance_m"], "line", "trail"))
    widest = max(POI_RADIUS_M.values())
    for row in db[m.POIS].aggregate(
        [
            {
                "$geoNear": {
                    "near": point, "key": "geom", "distanceField": "distance_m",
                    "maxDistance": widest, "spherical": True,
                    "query": {"status": "active", "category": {"$in": list(POI_RADIUS_M)}},
                }
            },
            {"$project": {"distance_m": 1, "category": 1}},
        ]
    ):  # fmt: skip
        if row["distance_m"] <= POI_RADIUS_M[row["category"]]:
            links.append(Link("poi", row["_id"], row["distance_m"], "point", row["category"]))
    for area in db[m.AREAS].find(
        {
            "status": "active",
            "kind": {"$in": AREA_KINDS},
            "geom": {"$geoIntersects": {"$geometry": point}},
        },
        {"kind": 1},
    ):
        links.append(Link("area", area["_id"], 0.0, "inside", area["kind"]))
    return links


def primary_link(links: list[Link]) -> Link:
    """The main target: the closest trail, otherwise the closest place, otherwise an area."""
    for kind in ("trail", "poi", "area"):
        of_kind = [link for link in links if link.type == kind]
        if of_kind:
            return min(of_kind, key=lambda link: link.distance_m)
    raise ValueError("no links")
