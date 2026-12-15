"""Extrage punctele de interes (vârfuri, cabane, izvoare etc.) din PBF (issue #102).

Sursele sunt noduri, poteci închise și relații multipolygon. Pentru suprafețe, punctul e
centroidul, iar pentru forme concave sau găuri (centroid în afara conturului) un punct de
pe suprafață. Lipsa numelui sau a altitudinii rămâne `None`, nu se inventează nimic.
"""

import re
from collections.abc import Callable, Mapping
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import NamedTuple

import osmium
from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.geometry.base import BaseGeometry

ELE_MIN_M = -500
ELE_MAX_M = 5000

PRESERVED_TAGS = (
    "name:hu",
    "name:en",
    "name:de",
    "alt_name",
    "old_name",
    "loc_name",
    "opening_hours",
    "website",
    "phone",
    "capacity",
    "drinking_water",
    "operator",
    "fee",
    "dog",
    "wheelchair",
    "climbing:grade:uiaa:min",
    "climbing:grade:uiaa:max",
    "climbing:routes",
)

_SHELTER_TYPES = frozenset({"basic_hut", "weather_shelter", "lean_to"})
_PLACES = frozenset({"city", "town", "village", "hamlet"})
_LAKES = frozenset({"lake", "reservoir"})
_TYPE_ORDER = {"n": 0, "w": 1, "r": 2}
_RUINS = frozenset({"ruins", "castle", "fort", "archaeological_site"})
_MASTS = frozenset({"mast", "communications_tower"})
_BARRIERS = frozenset({"lift_gate", "gate", "chain"})
_TRACKS = frozenset({"track", "path"})
#: Categories that OSM maps as lines too (open ways); the POI is one point on the line (#1078).
_LINE_CATEGORIES = frozenset({"via_ferrata", "couloir", "gorge"})


class Poi(NamedTuple):
    osm_type: str  # "n" nod, "w" potecă închisă, "r" relație multipolygon
    osm_id: int
    category: str
    name: str | None
    ele_m: int | None
    tags: dict[str, str]
    lon: float
    lat: float


def _is_shelter(tags: Mapping[str, str]) -> bool:
    if tags.get("amenity") != "shelter":
        return False
    # Adăpostul de autobuz nu e adăpost de munte.
    if "public_transport" in tags or tags.get("highway") == "bus_stop":
        return False
    return tags.get("shelter_type") in {None, *_SHELTER_TYPES}


def _is_lake(tags: Mapping[str, str]) -> bool:
    return tags.get("natural") == "water" and tags.get("water") in _LAKES and bool(tags.get("name"))


def _is_climbing(tags: Mapping[str, str]) -> bool:
    return tags.get("sport") == "climbing" or tags.get("climbing") in {"crag", "area"}


def _is_wayside_cross(tags: Mapping[str, str]) -> bool:
    return (
        tags.get("historic") in {"wayside_cross", "wayside_shrine"}
        or tags.get("man_made") == "cross"
        or tags.get("summit:cross") == "yes"
    )


def _is_weather_station(tags: Mapping[str, str]) -> bool:
    if tags.get("man_made") != "monitoring_station":
        return False
    name = (tags.get("name") or "").lower()
    return tags.get("monitoring:weather") == "yes" or "meteo" in name or "weather" in name


def _is_mast(tags: Mapping[str, str]) -> bool:
    man_made = tags.get("man_made")
    return man_made in _MASTS or (man_made == "tower" and tags.get("tower:type") == "communication")


# Ordinea contează: un obiect primește prima categorie care se potrivește.
_CATEGORIES: tuple[tuple[str, Callable[[Mapping[str, str]], bool]], ...] = (
    ("peak", lambda t: t.get("natural") == "peak"),
    ("saddle", lambda t: t.get("natural") == "saddle" or t.get("mountain_pass") == "yes"),
    ("alpine_hut", lambda t: t.get("tourism") == "alpine_hut"),
    ("wilderness_hut", lambda t: t.get("tourism") == "wilderness_hut"),
    ("shelter", _is_shelter),
    ("camp_site", lambda t: t.get("tourism") == "camp_site"),
    ("spring", lambda t: t.get("natural") == "spring"),
    ("drinking_water", lambda t: t.get("amenity") == "drinking_water"),
    ("viewpoint", lambda t: t.get("tourism") == "viewpoint"),
    ("waterfall", lambda t: t.get("waterway") == "waterfall"),
    ("cave_entrance", lambda t: t.get("natural") == "cave_entrance"),
    ("lake", _is_lake),
    ("parking", lambda t: t.get("amenity") == "parking"),
    ("bus_stop", lambda t: t.get("highway") == "bus_stop"),
    ("mountain_rescue", lambda t: t.get("emergency") == "mountain_rescue"),
    ("picnic_site", lambda t: t.get("tourism") == "picnic_site"),
    (
        "information",
        lambda t: t.get("tourism") == "information" and t.get("information") in {"board", "map"},
    ),
    (
        "guidepost",
        lambda t: t.get("tourism") == "information" and t.get("information") == "guidepost",
    ),
    ("place", lambda t: t.get("place") in _PLACES),
    ("climbing_crag", _is_climbing),
    ("wayside_cross", _is_wayside_cross),
    ("ruins", lambda t: t.get("historic") in _RUINS),
    ("weather_station", _is_weather_station),
    ("mast", _is_mast),
    ("via_ferrata", lambda t: t.get("highway") == "via_ferrata"),
    ("couloir", lambda t: t.get("natural") == "couloir"),
    ("sinkhole", lambda t: t.get("natural") == "sinkhole"),
    ("gorge", lambda t: t.get("natural") == "gorge"),
)

_UNIT = re.compile(r"\s*m(?:etri|eters?)?\.?$", re.IGNORECASE)
_THOUSANDS = re.compile(r"^-?\d{1,3}(?:[.,]\d{3})+$")
_DECIMAL = re.compile(r"^-?\d+(?:[.,]\d+)?$")


def categorize(tags: Mapping[str, str], *, on_track: bool = False) -> str | None:
    """Prima categorie din tabel potrivită etichetelor, sau `None`.

    `on_track`: nodul e pe un `highway=track` sau `highway=path`; doar atunci o barieră
    (`lift_gate`, `gate`, `chain`) e punct de interes (porțile din sate nu sunt).
    """
    for category, matches in _CATEGORIES:
        if matches(tags):
            return category
    if on_track and tags.get("barrier") in _BARRIERS:
        return "barrier"
    return None


def parse_ele(value: str | None) -> int | None:
    """Altitudinea în metri din `ele`; `None` dacă lipsește, e ilizibilă sau implauzibilă."""
    if value is None:
        return None
    text = _UNIT.sub("", value.strip()).strip()
    if _THOUSANDS.match(text):
        text = text.replace(".", "").replace(",", "")
    elif _DECIMAL.match(text):
        text = text.replace(",", ".")
    else:
        return None
    meters = int(Decimal(text).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    return meters if ELE_MIN_M <= meters <= ELE_MAX_M else None


def _poi(
    osm_type: str, osm_id: int, tags: Mapping[str, str], category: str, lon: float, lat: float
) -> Poi:
    return Poi(
        osm_type=osm_type,
        osm_id=osm_id,
        category=category,
        name=tags.get("name") or None,
        ele_m=parse_ele(tags.get("ele")),
        tags={k: tags[k] for k in PRESERVED_TAGS if k in tags},
        lon=lon,
        lat=lat,
    )


def _area_geometry(area: osmium.osm.Area) -> BaseGeometry | None:
    polygons: list[Polygon] = []
    for outer in area.outer_rings():
        shell = [(n.lon, n.lat) for n in outer if n.location.valid()]
        holes = [
            [(n.lon, n.lat) for n in inner if n.location.valid()]
            for inner in area.inner_rings(outer)
        ]
        if len(shell) < 4:
            continue
        polygon = Polygon(shell, [h for h in holes if len(h) >= 4])
        if not polygon.is_valid:
            polygon = polygon.buffer(0)
        if not polygon.is_empty:
            polygons.append(polygon)
    if not polygons:
        return None
    return polygons[0] if len(polygons) == 1 else MultiPolygon(polygons)


def _inside_point(geometry: BaseGeometry) -> Point:
    """Centroidul dacă e în interior, altfel un punct sigur de pe suprafață."""
    centroid = geometry.centroid
    return centroid if geometry.contains(centroid) else geometry.representative_point()


def _line_point(category: str, coords: list[tuple[float, float]]) -> Point | None:
    """Un punct pe o linie deschisă: capătul de jos (via ferrata), de sus (horn), mijlocul (chei).

    Presupune convenția OSM de a desena linia în sensul urcării; fără altitudinea nodurilor nu
    se poate verifica, așa că pentru linii desenate invers punctul cade la celălalt capăt.
    """
    if len(coords) < 2:
        return None
    if category == "via_ferrata":
        return Point(*coords[0])
    if category == "couloir":
        return Point(*coords[-1])
    return LineString(coords).interpolate(0.5, normalized=True)


def _barrier_nodes_on_tracks(pbf_path: Path) -> frozenset[int]:
    """Id-urile nodurilor cu `barrier=lift_gate|gate|chain` care sunt pe un drum sau o potecă."""
    barriers: set[int] = set()
    for node in osmium.FileProcessor(pbf_path, osmium.osm.NODE):
        if node.tags.get("barrier") in _BARRIERS:
            barriers.add(node.id)
    if not barriers:
        return frozenset()
    found: set[int] = set()
    for way in osmium.FileProcessor(pbf_path, osmium.osm.WAY):
        if way.tags.get("highway") in _TRACKS:
            found.update(ref.ref for ref in way.nodes if ref.ref in barriers)
    return frozenset(found)


def extract_pois(pbf_path: str | Path) -> list[Poi]:
    """Punctele de interes din `pbf_path`, sortate după tip (nod, potecă, relație) și id."""
    # Suprafețele se construiesc din poteci și relații, deci trebuie citite și ele.
    entities = osmium.osm.NODE | osmium.osm.WAY | osmium.osm.RELATION | osmium.osm.AREA
    on_tracks = _barrier_nodes_on_tracks(Path(pbf_path))
    processor = osmium.FileProcessor(Path(pbf_path), entities)
    pois: list[Poi] = []
    for obj in processor.with_locations().with_areas():
        tags = {tag.k: tag.v for tag in obj.tags}
        if not tags:
            continue
        on_track = isinstance(obj, osmium.osm.Node) and obj.id in on_tracks
        category = categorize(tags, on_track=on_track)
        if category is None:
            continue
        if isinstance(obj, osmium.osm.Way):
            # Liniile deschise (via ferrata, horn, chei); cele închise vin ca suprafețe.
            if category in _LINE_CATEGORIES and not obj.is_closed():
                coords = [(n.lon, n.lat) for n in obj.nodes if n.location.valid()]
                point = _line_point(category, coords)
                if point is not None:
                    pois.append(_poi("w", obj.id, tags, category, point.x, point.y))
        elif isinstance(obj, osmium.osm.Node):
            if obj.location.valid():
                pois.append(_poi("n", obj.id, tags, category, obj.lon, obj.lat))
        elif isinstance(obj, osmium.osm.Area):
            geometry = _area_geometry(obj)
            if geometry is None:
                continue
            point = _inside_point(geometry)
            osm_type = "w" if obj.from_way() else "r"
            pois.append(_poi(osm_type, obj.orig_id(), tags, category, point.x, point.y))
    return sorted(pois, key=lambda p: (_TYPE_ORDER[p.osm_type], p.osm_id))
