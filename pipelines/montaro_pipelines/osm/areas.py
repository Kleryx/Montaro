"""Județe și arii protejate din PBF și legătura lor cu traseele (issue #192, step 60).

Traducere din SQL în MongoDB: `areas` e upsert după `(osm_type, osm_id)` (citim documentele
existente o dată și planificăm `InsertOne`/`UpdateOne`), `ST_Intersection`/`ST_Length` din
PostGIS devin Shapely în proiecția Stereo 70 (metri), iar `trail_areas` rămâne o colecție de
legături, înlocuită traseu cu traseu. Nimic nu se scrie aici: runner-ul aplică planul după ce
toți pașii au reușit.

Datele sunt din OpenStreetMap (© OpenStreetMap contributors, ODbL). Nu se importă siturile
Natura 2000 și nici rezervațiile mici (doar `protect_class` 2 și 5, ori `boundary=national_park`).
"""

import uuid
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, NamedTuple

import montaro_api.core.models as m
import osmium
import shapely
from pymongo import InsertOne, UpdateOne
from pymongo.database import Database
from pyproj import Transformer
from shapely import STRtree
from shapely.geometry import LineString, MultiLineString, MultiPolygon, Polygon, mapping, shape
from shapely.geometry.base import BaseGeometry
from shapely.geometry.polygon import orient
from shapely.ops import transform

from montaro_pipelines.osm.load import WriteOp, _existing

Document = dict[str, Any]

#: Un traseu e legat de o zonă dacă e complet în ea sau intersecția are cel puțin atâția metri.
MIN_OVERLAP_M = 100
COUNTY_ADMIN_LEVEL = "4"
#: `protect_class` 2 = parc național, 5 = parc natural.
PARK_CLASSES = frozenset({"2", "5"})
_TYPE_ORDER = {"w": 0, "r": 1}
_TO_METRES = Transformer.from_crs("EPSG:4326", "EPSG:3844", always_xy=True).transform


class OsmArea(NamedTuple):
    osm_type: str  # "w" potecă închisă, "r" relație
    osm_id: int
    kind: str  # "county" | "protected_area"
    name: str
    protect_class: int | None
    geometry: MultiPolygon


def area_kind(tags: Mapping[str, str]) -> str | None:
    """`county`, `protected_area` sau `None` (zonă ignorată); doar zonele cu `name`."""
    if not tags.get("name"):
        return None
    boundary = tags.get("boundary")
    if boundary == "administrative":
        return "county" if tags.get("admin_level") == COUNTY_ADMIN_LEVEL else None
    if boundary == "national_park":
        return "protected_area"
    if boundary == "protected_area" and tags.get("protect_class") in PARK_CLASSES:
        return "protected_area"
    return None


def _valid_multipolygon(geometry: BaseGeometry) -> MultiPolygon | None:
    if not geometry.is_valid:
        geometry = shapely.make_valid(geometry)
    polygons: list[Polygon] = []
    parts = getattr(geometry, "geoms", [geometry])
    for part in parts:
        if isinstance(part, Polygon) and not part.is_empty:
            polygons.append(orient(part))
        elif hasattr(part, "geoms"):  # GeometryCollection din make_valid
            polygons.extend(orient(p) for p in part.geoms if isinstance(p, Polygon))
    polygons = [p for p in polygons if p.area > 0]
    return MultiPolygon(polygons) if polygons else None


def _area_geometry(area: osmium.osm.Area) -> MultiPolygon | None:
    polygons: list[Polygon] = []
    for outer in area.outer_rings():
        shell = [(n.lon, n.lat) for n in outer if n.location.valid()]
        holes = [
            [(n.lon, n.lat) for n in inner if n.location.valid()]
            for inner in area.inner_rings(outer)
        ]
        if len(shell) < 4:
            continue
        polygons.append(Polygon(shell, [h for h in holes if len(h) >= 4]))
    if not polygons:
        return None
    return _valid_multipolygon(MultiPolygon(polygons))


def extract_areas(pbf_path: str | Path) -> list[OsmArea]:
    """Județele și parcurile din `pbf_path`, sortate după tip și id."""
    entities = osmium.osm.NODE | osmium.osm.WAY | osmium.osm.RELATION | osmium.osm.AREA
    processor = osmium.FileProcessor(Path(pbf_path), entities)
    found: dict[tuple[str, int], OsmArea] = {}
    for obj in processor.with_locations().with_areas():
        if not isinstance(obj, osmium.osm.Area):
            continue
        tags = {tag.k: tag.v for tag in obj.tags}
        kind = area_kind(tags)
        if kind is None:
            continue
        geometry = _area_geometry(obj)
        if geometry is None:
            continue
        osm_type = "w" if obj.from_way() else "r"
        protect = tags.get("protect_class")
        found[(osm_type, obj.orig_id())] = OsmArea(
            osm_type,
            obj.orig_id(),
            kind,
            tags["name"],
            int(protect) if protect in PARK_CLASSES else None,
            geometry,
        )
    return sorted(found.values(), key=lambda a: (_TYPE_ORDER[a.osm_type], a.osm_id))


def _round_geojson(geometry: BaseGeometry) -> Document:
    geojson = mapping(geometry)

    def rnd(value: Any) -> Any:
        if isinstance(value, (list, tuple)):
            return [rnd(v) for v in value]
        return round(float(value), 7)

    return {"type": geojson["type"], "coordinates": rnd(geojson["coordinates"])}


def area_fields(area: OsmArea) -> Document:
    return {
        "kind": area.kind,
        "name": area.name,
        "geom": _round_geojson(area.geometry),
        "osm_type": area.osm_type,
        "osm_id": area.osm_id,
        "protect_class": area.protect_class,
        "source": "osm",
        "status": "active",
    }


@dataclass(slots=True)
class AreaPlan:
    writes: list[tuple[str, list[WriteOp]]] = field(default_factory=list)
    stats: dict[str, Any] = field(default_factory=dict)
    #: Zonele active după import: `(id, geometrie în metri)`.
    active: list[tuple[uuid.UUID, BaseGeometry]] = field(default_factory=list)

    def add(self, collection: str, ops: list[WriteOp]) -> None:
        if ops:
            self.writes.append((collection, ops))


def _to_metres(geometry: BaseGeometry) -> BaseGeometry:
    return transform(_TO_METRES, geometry)


def plan_areas(db: Database[Document], areas: Sequence[OsmArea]) -> AreaPlan:
    """Upsert-uri pentru zonele OSM; cele dispărute devin `retired`, cele `editor` nu se ating."""
    plan = AreaPlan()
    keys = [(a.osm_type, a.osm_id) for a in areas]
    existing = _existing(db, m.AREAS, keys, {"_id": 1, "source": 1, "status": 1})
    ops: list[WriteOp] = []
    inserted = updated = 0
    seen_ids: set[uuid.UUID] = set()
    for area in areas:
        old = existing.get((area.osm_type, area.osm_id))
        if old is not None and old.get("source") == "editor":
            continue
        fields = area_fields(area)
        if old is None:
            doc = m.new_document(m.AREAS, **fields)
            ops.append(InsertOne(doc))
            area_id = doc["_id"]
            inserted += 1
        else:
            area_id = old["_id"]
            ops.append(UpdateOne({"_id": area_id}, {"$set": m.touch(fields)}))
            updated += 1
        seen_ids.add(area_id)
        plan.active.append((area_id, _to_metres(area.geometry)))
    plan.add(m.AREAS, ops)

    retire_ids: list[uuid.UUID] = []
    if areas:  # un extras fără nicio zonă nu retrage nimic (extras prea mic sau stricat)
        cursor = db[m.AREAS].find(
            {
                "source": "osm",
                "status": "active",
                "kind": {"$in": ["county", "protected_area"]},
                "osm_id": {"$type": "number"},
            },
            {"_id": 1},
        )
        retire_ids = [doc["_id"] for doc in cursor if doc["_id"] not in seen_ids]
    if retire_ids:
        plan.add(
            m.AREAS,
            [UpdateOne({"_id": i}, {"$set": m.touch({"status": "retired"})}) for i in retire_ids],
        )
    plan.stats["areas_inserted"] = inserted
    plan.stats["areas_updated"] = updated
    plan.stats["areas_retired"] = len(retire_ids)
    plan.stats["areas_by_kind"] = {
        kind: sum(1 for a in areas if a.kind == kind) for kind in ("county", "protected_area")
    }
    # Zonele desenate de editori rămân active și se leagă și ele de trasee.
    for doc in db[m.AREAS].find(
        {"source": "editor", "status": "active"}, {"_id": 1, "geom": 1}
    ):
        plan.active.append((doc["_id"], _to_metres(shape(doc["geom"]))))
    return plan


def link_trails(
    trails: Iterable[tuple[uuid.UUID, Sequence[Sequence[Sequence[float]]]]],
    areas: Sequence[tuple[uuid.UUID, BaseGeometry]],
    min_overlap_m: float = MIN_OVERLAP_M,
) -> list[Document]:
    """Legături `trail_areas`: traseul e în zonă sau intersecția are cel puțin `min_overlap_m`.

    `trails` are geometria în grade (părțile unui MultiLineString), `areas` în metri.
    """
    if not areas:
        return []
    geometries = [geometry for _, geometry in areas]
    shapely.prepare(geometries)
    tree = STRtree(geometries)
    links: list[Document] = []
    for trail_id, parts in trails:
        lines = [
            LineString([_TO_METRES(x, y) for x, y, *_ in part]) for part in parts if len(part) >= 2
        ]
        if not lines:
            continue
        route = MultiLineString(lines)
        for index in sorted(int(i) for i in tree.query(route)):
            zone = geometries[index]
            if zone.covers(route) or route.intersection(zone).length >= min_overlap_m:
                links.append({"trail_id": trail_id, "area_id": areas[index][0]})
    return links
