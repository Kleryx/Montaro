"""Județe, arii protejate și masive din PBF și legătura lor cu traseele (#192, #849; step 60).

Traducere din SQL în MongoDB: `areas` e upsert după `(osm_type, osm_id)` (citim documentele
existente o dată și planificăm `InsertOne`/`UpdateOne`), `ST_Intersection`/`ST_Length` din
PostGIS devin Shapely în proiecția Stereo 70 (metri), iar `trail_areas` rămâne o colecție de
legături, înlocuită traseu cu traseu. Nimic nu se scrie aici: runner-ul aplică planul după ce
toți pașii au reușit.

Datele sunt din OpenStreetMap (© OpenStreetMap contributors, ODbL). Nu se importă siturile
Natura 2000 (în afară de masivele de mai jos) și nici rezervațiile mici (doar `protect_class` 2 și 5, ori `boundary=national_park`).

Masivele (#849) au doar contururi din OSM, nu se desenează nimic. În OSM, masivele românești
aproape nu au contur propriu (`natural=mountain_range` sau `boundary=region` +
`region:type=mountain_area`; azi doar Perșani). De aceea, la decizia owner-ului, siturile Natura
2000 din `N2000_MASSIFS`, care acoperă un masiv și îi poartă numele, se importă tot ca masive:
granița e a sitului protejat, nu a masivului geografic. Grupele mari de munți
(`boundary=geomorphological-unit`, de exemplu „Southern Carpathians”) nu sunt masive. Extrasul
Geofabrik prinde și margini din țările vecine, așa că se păstrează doar zonele aflate în cea mai
mare parte în România (conturul țării, `admin_level=2`, din același extras).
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
COUNTRY_ADMIN_LEVEL = "2"
COUNTRY_CODE = "RO"
#: O zonă e păstrată dacă cel puțin atâta din suprafața ei e în România.
MIN_SHARE_IN_COUNTRY = 0.5
#: `protect_class` 2 = parc național, 5 = parc natural.
PARK_CLASSES = frozenset({"2", "5"})
_TYPE_ORDER = {"w": 0, "r": 1}
#: Situri Natura 2000 (relații OSM) importate ca masive, cu numele masivului. Conturul e al
#: sitului. Când OSM capătă conturul masivului propriu-zis, situl se scoate de aici.
N2000_MASSIFS: dict[int, str] = {
    2195523: "Munții Țarcu",
    2196488: "Muntele Mare",
    2196489: "Leaota",
    2196506: "Trascău",
    2196511: "Igniș",
    2196558: "Bucegi",
    2196572: "Piatra Craiului",
    2196608: "Piatra Mare",
    2196619: "Munții Almăjului - Locvei",
    2196633: "Munții Gutâi",
    2201610: "Munții Bihor",
    2201620: "Munții Apuseni - Vlădeasa",
    2201635: "Munții Făgăraș",
    2201703: "Parâng",
    2453925: "Nemira - Lapoș",
    2559648: "Harghita Mădăraș",
    2561748: "Călimani - Gurghiu",
}
_TO_METRES = Transformer.from_crs("EPSG:4326", "EPSG:3844", always_xy=True).transform


class OsmArea(NamedTuple):
    osm_type: str  # "w" potecă închisă, "r" relație
    osm_id: int
    kind: str  # "county" | "protected_area" | "massif"
    name: str
    protect_class: int | None
    geometry: MultiPolygon


def is_massif(tags: Mapping[str, str]) -> bool:
    """Masiv muntos cu contur: lanț de munți sau regiune montană, nu grupă mare și nu sit protejat."""
    boundary = tags.get("boundary")
    if boundary in ("geomorphological-unit", "protected_area", "national_park"):
        return False
    if tags.get("natural") == "mountain_range":
        return True
    return boundary == "region" and tags.get("region:type") == "mountain_area"


def area_name(tags: Mapping[str, str]) -> str | None:
    """Numele românesc când există (`name:ro`), altfel `name`."""
    return tags.get("name:ro") or tags.get("name") or None


def is_country(tags: Mapping[str, str]) -> bool:
    return (
        tags.get("boundary") == "administrative"
        and tags.get("admin_level") == COUNTRY_ADMIN_LEVEL
        and tags.get("ISO3166-1") == COUNTRY_CODE
    )


def area_kind(tags: Mapping[str, str]) -> str | None:
    """`county`, `protected_area`, `massif` sau `None` (zonă ignorată); doar zonele cu nume."""
    if not area_name(tags):
        return None
    if is_massif(tags):
        return "massif"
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


def in_country(geometry: BaseGeometry, country: BaseGeometry | None) -> bool:
    """Zona e în cea mai mare parte în țară; fără contur de țară nu se filtrează nimic."""
    if country is None:
        return True
    if geometry.area <= 0:
        return country.covers(geometry.representative_point())
    return geometry.intersection(country).area / geometry.area >= MIN_SHARE_IN_COUNTRY


def extract_areas(pbf_path: str | Path) -> list[OsmArea]:
    """Județele, parcurile și masivele din România aflate în `pbf_path`, sortate după tip și id."""
    entities = osmium.osm.NODE | osmium.osm.WAY | osmium.osm.RELATION | osmium.osm.AREA
    processor = osmium.FileProcessor(Path(pbf_path), entities)
    found: dict[tuple[str, int], OsmArea] = {}
    country: BaseGeometry | None = None
    for obj in processor.with_locations().with_areas():
        if not isinstance(obj, osmium.osm.Area):
            continue
        tags = {tag.k: tag.v for tag in obj.tags}
        if is_country(tags):
            country = _area_geometry(obj)
            continue
        osm_type = "w" if obj.from_way() else "r"
        n2k_name = N2000_MASSIFS.get(obj.orig_id()) if osm_type == "r" else None
        kind = "massif" if n2k_name else area_kind(tags)
        if kind is None:
            continue
        geometry = _area_geometry(obj)
        if geometry is None:
            continue
        protect = tags.get("protect_class")
        found[(osm_type, obj.orig_id())] = OsmArea(
            osm_type,
            obj.orig_id(),
            kind,
            n2k_name or area_name(tags) or "",
            int(protect) if kind == "protected_area" and protect in PARK_CLASSES else None,
            geometry,
        )
    if country is not None:
        shapely.prepare(country)
    kept = [a for a in found.values() if in_country(a.geometry, country)]
    return sorted(kept, key=lambda a: (_TYPE_ORDER[a.osm_type], a.osm_id))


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
                "kind": {"$in": ["county", "protected_area", "massif"]},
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
        kind: sum(1 for a in areas if a.kind == kind)
        for kind in ("county", "protected_area", "massif")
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
