"""Loads assembled routes, their ways and the POIs into MongoDB (issue #147, step 30).

MongoDB translation of the SQL design: instead of `COPY` into temporary tables followed by
`INSERT ... ON CONFLICT (osm_type, osm_id)`, the existing documents are read once by
`(osm_type, osm_id)` and the load is planned as bulk operations (`InsertOne` for new documents,
`UpdateOne` for existing ones, `ReplaceOne(upsert=True)` for ways keyed by their OSM id). The
plan is not applied here: the import runner applies it only after every step succeeded.

The slug is chosen once, on insert, and never rewritten on reimport.
"""

import hashlib
import re
import unicodedata
import uuid
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

import montaro_api.core.models as m
from montaro_geo.marking import parse_marking
from pymongo import DeleteMany, InsertOne, ReplaceOne, UpdateOne
from pymongo.database import Database
from pyproj import Geod, Transformer
from shapely import STRtree
from shapely.geometry import LineString, Point

from montaro_pipelines.osm.assemble import AssembledRoute, Coord
from montaro_pipelines.osm.direction import LOOP_MAX_M, DirectionResult
from montaro_pipelines.osm.extract import WAY_TAGS
from montaro_pipelines.osm.model import RouteRelation, Way
from montaro_pipelines.osm.pois import Poi

Document = dict[str, Any]
WriteOp = InsertOne[Document] | UpdateOne | ReplaceOne[Document] | DeleteMany

#: A POI belongs to a trail when it is at most this far (metres) from its main geometry.
TRAIL_POI_MAX_M = 100
#: A parking is kept on a trail only when it is at most this far (metres) from one of its ends.
PARKING_MAX_FROM_END_M = 2000
SLUG_MAX_NAME = 60
#: Way properties copied as top-level fields of `trail_ways` (read by the trail tiles).
WAY_PROPERTIES = ("highway", "sac_scale", "trail_visibility", "surface")

_GEOD = Geod(ellps="WGS84")
#: Stereo 70, Romania's national projection: metric distances for the trail–POI links.
_TO_METRES = Transformer.from_crs("EPSG:4326", "EPSG:3844", always_xy=True)
_ROMANIAN = str.maketrans("șşțţăâîȘŞȚŢĂÂÎ", "ssttaaiSSTTAAI")
_NON_SLUG = re.compile(r"[^a-z0-9]+")


@dataclass(slots=True)
class PreparedTrail:
    """A relation ready to load: assembled, oriented, with its activity."""

    relation: RouteRelation
    route: AssembledRoute
    activity: str
    direction: DirectionResult


@dataclass(slots=True)
class LoadPlan:
    """Bulk operations per collection, in the order they must be applied."""

    writes: list[tuple[str, list[WriteOp]]] = field(default_factory=list)
    stats: dict[str, int] = field(default_factory=dict)
    #: `(osm_type, osm_id)` of every trail and POI in the extract.
    seen_trails: set[tuple[str, int]] = field(default_factory=set)
    seen_pois: set[tuple[str, int]] = field(default_factory=set)
    #: Trails inserted now or whose geometry changed (for the following steps).
    changed_trail_ids: list[uuid.UUID] = field(default_factory=list)

    def add(self, collection: str, ops: list[WriteOp]) -> None:
        if ops:
            self.writes.append((collection, ops))


def slugify(text: str) -> str:
    """Lower case ASCII words joined by `-`, without Romanian (or other) diacritics."""
    decomposed = unicodedata.normalize("NFKD", text.translate(_ROMANIAN))
    ascii_only = "".join(c for c in decomposed if not unicodedata.combining(c))
    return _NON_SLUG.sub("-", ascii_only.lower()).strip("-")


def make_slug(name: str | None, from_name: str | None, to_name: str | None, osm_id: int) -> str:
    """At most 60 characters of the name (or "from–to", or "traseu") followed by `-<osm_id>`."""
    base = ""
    if name:
        base = slugify(name)
    if not base and from_name and to_name:
        base = slugify(f"{from_name} {to_name}")
    if not base:
        base = "traseu"
    base = base[:SLUG_MAX_NAME].rstrip("-") or "traseu"
    return f"{base}-{osm_id}"


def clean_line(coords: Iterable[Coord]) -> list[list[float]]:
    """Coordinates rounded to 7 decimals, without consecutive duplicates (2dsphere rejects them)."""
    line: list[list[float]] = []
    for lon, lat in coords:
        point = [round(lon, 7), round(lat, 7)]
        if not line or line[-1] != point:
            line.append(point)
    return line


def clean_parts(parts: Iterable[Sequence[Coord]]) -> list[list[list[float]]]:
    return [line for line in (clean_line(part) for part in parts) if len(line) >= 2]


def geometry_hash(parts: Sequence[Sequence[Sequence[float]]]) -> str:
    """SHA-256 of the coordinates rounded to 6 decimals, part by part."""
    digest = hashlib.sha256()
    for part in parts:
        digest.update(b"|")
        for lon, lat in part:
            digest.update(f"{lon:.6f},{lat:.6f};".encode())
    return digest.hexdigest()


def _point(coord: Sequence[float]) -> Document:
    return {"type": "Point", "coordinates": [coord[0], coord[1]]}


def _distance_m(a: Sequence[float], b: Sequence[float]) -> float:
    return float(_GEOD.inv(a[0], a[1], b[0], b[1])[2])


def trail_fields(
    prepared: PreparedTrail, parts: list[list[list[float]]], run_id: uuid.UUID
) -> Document:
    """Fields set on every import (insert and update)."""
    relation, route, direction = prepared.relation, prepared.route, prepared.direction
    tags = relation.tags
    start, end = parts[0][0], parts[-1][-1]
    marking = parse_marking(tags.get("osmc:symbol"), tags.get("colour"))
    return {
        "osm_type": "r",
        "osm_id": relation.id,
        "osm_version": relation.version,
        "osm_timestamp": relation.timestamp,
        "name": tags.get("name"),
        "ref": tags.get("ref"),
        "from_name": direction.from_name,
        "to_name": direction.to_name,
        "activity": prepared.activity,
        "geom": {"type": "MultiLineString", "coordinates": parts},
        "geometry_hash": geometry_hash(parts),
        "start_point": _point(start),
        "end_point": _point(end),
        "is_loop": _distance_m(start, end) <= LOOP_MAX_M,
        "length_m": max(0, int(route.length_m)),
        "gap_count": len(route.gaps),
        "gap_length_m": sum(gap.distance_m for gap in route.gaps),
        "osm_direction_reversed": direction.reversed,
        "direction_confidence": direction.confidence,
        "marking": (
            {"shape": marking.shape, "color": marking.color, "raw": marking.raw}
            if marking
            else None
        ),
        "tags": dict(tags),
        "last_import_run_id": run_id,
        "status": "active",
    }


def way_document(way: Way) -> Document | None:
    line = clean_line(way.coords)
    if len(line) < 2:
        return None
    doc: Document = {"_id": way.id, "geom": {"type": "LineString", "coordinates": line}}
    for key in WAY_PROPERTIES:
        doc[key] = way.tags.get(key)
    doc["tags"] = {k: v for k, v in way.tags.items() if k in WAY_TAGS}
    return doc


def poi_fields(poi: Poi, run_id: uuid.UUID) -> Document:
    return {
        "osm_type": poi.osm_type,
        "osm_id": poi.osm_id,
        "category": poi.category,
        "name": poi.name,
        "ele_m": poi.ele_m,
        "geom": _point((round(poi.lon, 7), round(poi.lat, 7))),
        "tags": dict(poi.tags),
        "last_import_run_id": run_id,
        "status": "active",
    }


def _existing(
    db: Database[Document], collection: str, keys: Iterable[tuple[str, int]], projection: Document
) -> dict[tuple[str, int], Document]:
    """Existing documents by `(osm_type, osm_id)`, read in batches."""
    by_type: dict[str, list[int]] = defaultdict(list)
    for osm_type, osm_id in keys:
        by_type[osm_type].append(osm_id)
    found: dict[tuple[str, int], Document] = {}
    for osm_type, ids in by_type.items():
        for start in range(0, len(ids), 10_000):
            cursor = db[collection].find(
                {"osm_type": osm_type, "osm_id": {"$in": ids[start : start + 10_000]}},
                {"osm_type": 1, "osm_id": 1, **projection},
            )
            for doc in cursor:
                found[(doc["osm_type"], doc["osm_id"])] = doc
    return found


@dataclass(slots=True)
class _TrailGeometry:
    trail_id: uuid.UUID
    lines: list[LineString]  # in metres, Stereo 70
    offsets: list[float]  # cumulative length before each part
    ends: list[tuple[float, float]]


def _to_metres(coords: Sequence[Sequence[float]]) -> list[tuple[float, float]]:
    xs, ys = _TO_METRES.transform([c[0] for c in coords], [c[1] for c in coords])
    return list(zip(xs, ys, strict=True))


def _trail_geometry(trail_id: uuid.UUID, parts: list[list[list[float]]]) -> _TrailGeometry:
    lines = [LineString(_to_metres(part)) for part in parts]
    offsets: list[float] = []
    total = 0.0
    for line in lines:
        offsets.append(total)
        total += line.length
    first, last = lines[0].coords[0], lines[-1].coords[-1]
    return _TrailGeometry(trail_id, lines, offsets, [(first[0], first[1]), (last[0], last[1])])


def link_trail_pois(
    trails: Sequence[tuple[uuid.UUID, list[list[list[float]]]]],
    pois: Sequence[tuple[uuid.UUID, Poi]],
) -> list[Document]:
    """`trail_pois` documents: POIs at most 100 m from the main geometry of a trail.

    `distance_along_m` is measured along the trail, adding up the parts before the nearest one;
    parkings are kept only at most 2 km from one of the trail ends.
    """
    if not trails or not pois:
        return []
    points_m = _to_metres([(poi.lon, poi.lat) for _, poi in pois])
    points = [Point(xy) for xy in points_m]
    tree = STRtree(points)
    links: list[Document] = []
    for trail_id, parts in trails:
        geometry = _trail_geometry(trail_id, parts)
        best: dict[int, tuple[float, float]] = {}
        for line, offset in zip(geometry.lines, geometry.offsets, strict=True):
            for index in tree.query(line, predicate="dwithin", distance=TRAIL_POI_MAX_M):
                point = points[int(index)]
                distance = line.distance(point)
                along = offset + line.project(point)
                current = best.get(int(index))
                if current is None or distance < current[0]:
                    best[int(index)] = (distance, along)
        for index, (distance, along) in sorted(best.items(), key=lambda item: item[1][1]):
            poi_id, poi = pois[index]
            if poi.category == "parking":
                x, y = points_m[index]
                nearest_end = min(
                    ((x - ex) ** 2 + (y - ey) ** 2) ** 0.5 for ex, ey in geometry.ends
                )
                if nearest_end > PARKING_MAX_FROM_END_M:
                    continue
            links.append(
                {
                    "trail_id": trail_id,
                    "poi_id": poi_id,
                    "distance_along_m": round(along),
                    "distance_from_trail_m": round(distance),
                }
            )
    return links


def plan_load(
    db: Database[Document],
    trails: Sequence[PreparedTrail],
    ways: Mapping[int, Way],
    pois: Sequence[Poi],
    run_id: uuid.UUID,
) -> LoadPlan:
    """Plans the upserts of trails, ways, members, POIs and trail–POI links."""
    plan = LoadPlan()
    stamp = m.now()

    # POIs: insert the new ones, update the others (their `_id` stays).
    plan.seen_pois = {(poi.osm_type, poi.osm_id) for poi in pois}
    existing_pois = _existing(db, m.POIS, plan.seen_pois, {"_id": 1})
    poi_ops: list[WriteOp] = []
    poi_ids: list[tuple[uuid.UUID, Poi]] = []
    for poi in pois:
        fields = poi_fields(poi, run_id)
        old = existing_pois.get((poi.osm_type, poi.osm_id))
        if old is None:
            doc = m.new_document(m.POIS, **fields)
            poi_ops.append(InsertOne(doc))
            poi_ids.append((doc["_id"], poi))
        else:
            poi_ops.append(UpdateOne({"_id": old["_id"]}, {"$set": m.touch(fields)}))
            poi_ids.append((old["_id"], poi))
    plan.stats["pois_inserted"] = len(pois) - len(existing_pois)
    plan.stats["pois_updated"] = len(existing_pois)
    plan.add(m.POIS, poi_ops)

    # Trails: the slug is generated only on insert.
    keys = [("r", prepared.relation.id) for prepared in trails]
    plan.seen_trails = set(keys)
    existing = _existing(db, m.TRAILS, keys, {"_id": 1, "geometry_hash": 1})
    trail_ops: list[WriteOp] = []
    loaded: list[tuple[uuid.UUID, list[list[list[float]]], PreparedTrail]] = []
    skipped = 0
    for prepared in trails:
        parts = clean_parts(prepared.route.parts)
        if not parts:
            skipped += 1
            continue
        fields = trail_fields(prepared, parts, run_id)
        old = existing.get(("r", prepared.relation.id))
        if old is None:
            slug = make_slug(
                fields["name"], fields["from_name"], fields["to_name"], fields["osm_id"]
            )
            doc = m.new_document(m.TRAILS, slug=slug, **fields)
            trail_ops.append(InsertOne(doc))
            trail_id = doc["_id"]
            plan.changed_trail_ids.append(trail_id)
        else:
            trail_id = old["_id"]
            trail_ops.append(UpdateOne({"_id": trail_id}, {"$set": m.touch(fields)}))
            if old.get("geometry_hash") != fields["geometry_hash"]:
                plan.changed_trail_ids.append(trail_id)
        loaded.append((trail_id, parts, prepared))
    plan.stats["trails_inserted"] = sum(
        1 for p in loaded if ("r", p[2].relation.id) not in existing
    )
    plan.stats["trails_updated"] = len(loaded) - plan.stats["trails_inserted"]
    plan.stats["trails_changed_geometry"] = len(plan.changed_trail_ids)
    plan.stats["trails_skipped_empty_geometry"] = skipped
    plan.add(m.TRAILS, trail_ops)

    # Ways used by the loaded trails, keyed by their OSM id.
    way_ids = {use.way_id for _, _, prepared in loaded for use in prepared.route.way_sequence}
    way_ops: list[WriteOp] = []
    stored_ways: set[int] = set()
    for way_id in sorted(way_ids):
        way = ways.get(way_id)
        way_doc = way_document(way) if way is not None else None
        if way_doc is not None:
            way_doc["updated_at"] = stamp
            way_ops.append(ReplaceOne({"_id": way_id}, way_doc, upsert=True))
            stored_ways.add(way_id)
    plan.stats["trail_ways"] = len(way_ops)
    plan.add(m.TRAIL_WAYS, way_ops)

    # Members and links are replaced trail by trail: old rows first, then the new ones.
    trail_ids = [trail_id for trail_id, _, _ in loaded]
    plan.add(
        m.TRAIL_WAY_MEMBERS, [DeleteMany({"trail_id": {"$in": trail_ids}})] if trail_ids else []
    )
    member_ops: list[WriteOp] = []
    for trail_id, _, prepared in loaded:
        sequence = 0
        for use in prepared.route.way_sequence:
            if use.way_id not in stored_ways:
                continue
            member_ops.append(
                InsertOne(
                    {
                        "trail_id": trail_id,
                        "sequence": sequence,
                        "way_id": use.way_id,
                        "role": use.role,
                        "reversed": use.reversed,
                    }
                )
            )
            sequence += 1
    plan.stats["trail_way_members"] = len(member_ops)
    plan.add(m.TRAIL_WAY_MEMBERS, member_ops)

    links = link_trail_pois([(trail_id, parts) for trail_id, parts, _ in loaded], poi_ids)
    plan.add(m.TRAIL_POIS, [DeleteMany({"trail_id": {"$in": trail_ids}})] if trail_ids else [])
    plan.add(m.TRAIL_POIS, [InsertOne(link) for link in links])
    plan.stats["trail_pois"] = len(links)
    return plan
