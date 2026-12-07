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
from shapely.geometry import MultiPolygon, Point, Polygon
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
    ("train_station", lambda t: t.get("railway") in {"station", "halt"}),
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
)

_UNIT = re.compile(r"\s*m(?:etri|eters?)?\.?$", re.IGNORECASE)
_THOUSANDS = re.compile(r"^-?\d{1,3}(?:[.,]\d{3})+$")
_DECIMAL = re.compile(r"^-?\d+(?:[.,]\d+)?$")


def categorize(tags: Mapping[str, str]) -> str | None:
    """Prima categorie din tabel potrivită etichetelor, sau `None`."""
    for category, matches in _CATEGORIES:
        if matches(tags):
            return category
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


def extract_pois(pbf_path: str | Path) -> list[Poi]:
    """Punctele de interes din `pbf_path`, sortate după tip (nod, potecă, relație) și id."""
    # Suprafețele se construiesc din poteci și relații, deci trebuie citite și ele.
    entities = osmium.osm.NODE | osmium.osm.WAY | osmium.osm.RELATION | osmium.osm.AREA
    processor = osmium.FileProcessor(Path(pbf_path), entities)
    pois: list[Poi] = []
    for obj in processor.with_locations().with_areas():
        tags = {tag.k: tag.v for tag in obj.tags}
        if not tags:
            continue
        category = categorize(tags)
        if category is None:
            continue
        if isinstance(obj, osmium.osm.Node):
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
