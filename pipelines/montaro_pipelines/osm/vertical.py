"""Via ferrata din OSM (issue #223, pasul 57).

Potecile `highway=via_ferrata` cu nume sunt grupate după nume și conectivitate (potecile cu același
nume care împart un nod OSM); fiecare grup devine un traseu cu `activity = "via_ferrata"`,
`osm_type = "w"` și `osm_id` = cea mai mică potecă din grup. Două grupuri cu același nume, dar
neconectate, rămân trasee separate. `tags.via_ferrata_scale` păstrează maximul scării OSM, dacă
există. Montaro nu oferă instrucțiuni tehnice: aici se păstrează doar geometria și etichetele OSM.

MongoDB: traseele noi se scriu cu `UpdateOne(..., upsert=True)` și `$setOnInsert`, nu cu
`InsertOne`, ca pasul 60 (care citește inserările de trasee după `osm_id`, doar pentru relații)
să nu confunde un id de potecă cu unul de relație. Traseele via ferrata dispărute din extras
se retrag aici, fiindcă pasul 40 se uită doar la relații.
"""

import uuid
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import montaro_api.core.models as m
import osmium
from pymongo import DeleteMany, InsertOne, ReplaceOne, UpdateOne
from pymongo.database import Database
from pyproj import Geod

from montaro_pipelines.osm.assemble import AssembleError, assemble
from montaro_pipelines.osm.load import (
    _existing,
    clean_parts,
    geometry_hash,
    make_slug,
    way_document,
)
from montaro_pipelines.osm.model import Member, RouteRelation, Way

Document = dict[str, Any]

ACTIVITY = "via_ferrata"
#: Scara OSM `via_ferrata_scale` merge de la 0 la 6.
MAX_SCALE = 6
LOOP_MAX_M = 100

_GEOD = Geod(ellps="WGS84")


@dataclass(slots=True)
class ViaFerrataGroup:
    osm_id: int
    name: str
    ways: list[Way]
    scale: int | None = None


@dataclass(slots=True)
class VerticalPlan:
    writes: list[tuple[str, list[Any]]] = field(default_factory=list)
    stats: dict[str, int] = field(default_factory=dict)
    issues: list[tuple[str, str, int, dict[str, Any]]] = field(default_factory=list)


def parse_scale(value: str | None) -> int | None:
    """`via_ferrata_scale` ca întreg între 0 și 6; orice altceva (lipsă, text) e `None`."""
    if value is None:
        return None
    text = value.strip()
    if not text.isdigit():
        return None
    number = int(text)
    return number if 0 <= number <= MAX_SCALE else None


def extract_via_ferrata(pbf_path: str | Path) -> list[Way]:
    """Potecile `highway=via_ferrata` cu nume, cu coordonate (o singură trecere PyOsmium)."""
    ways: list[Way] = []
    processor = osmium.FileProcessor(pbf_path, osmium.osm.NODE | osmium.osm.WAY)
    for obj in processor.with_locations("flex_mem"):
        if not isinstance(obj, osmium.osm.Way):
            continue
        tags = {tag.k: tag.v for tag in obj.tags}
        if tags.get("highway") != "via_ferrata" or not tags.get("name", "").strip():
            continue
        ways.append(
            Way(
                id=obj.id,
                node_ids=[n.ref for n in obj.nodes],
                coords=[(n.lon, n.lat) for n in obj.nodes if n.location.valid()],
                tags={
                    key: tags[key] for key in ("highway", "name", "via_ferrata_scale") if key in tags
                },
            )
        )
    return ways


def group_ways(ways: Iterable[Way]) -> list[ViaFerrataGroup]:
    """Grupează după nume (fără diferențe de spații) și conectivitate (un nod comun)."""
    by_name: dict[str, list[Way]] = defaultdict(list)
    for way in ways:
        if len(way.node_ids) >= 2 and len(way.coords) >= 2:
            by_name[" ".join(way.tags["name"].split()).casefold()].append(way)
    groups: list[ViaFerrataGroup] = []
    for same_name in by_name.values():
        parent = list(range(len(same_name)))

        def find(i: int, parent: list[int] = parent) -> int:
            while parent[i] != i:
                parent[i] = parent[parent[i]]
                i = parent[i]
            return i

        owner: dict[int, int] = {}
        for index, way in enumerate(same_name):
            for node in set(way.node_ids):
                if node in owner:
                    parent[find(index)] = find(owner[node])
                else:
                    owner[node] = index
        clusters: dict[int, list[Way]] = defaultdict(list)
        for index, way in enumerate(same_name):
            clusters[find(index)].append(way)
        for members in clusters.values():
            members.sort(key=lambda w: w.id)
            scales = [s for s in (parse_scale(w.tags.get("via_ferrata_scale")) for w in members) if s is not None]
            groups.append(
                ViaFerrataGroup(
                    osm_id=members[0].id,
                    name=" ".join(members[0].tags["name"].split()),
                    ways=members,
                    scale=max(scales) if scales else None,
                )
            )
    return sorted(groups, key=lambda g: g.osm_id)


def _fields(group: ViaFerrataGroup, parts: list[list[list[float]]], length_m: int, gaps: list[Any], run_id: uuid.UUID) -> Document:
    start, end = parts[0][0], parts[-1][-1]
    tags: dict[str, str] = {"highway": "via_ferrata", "name": group.name}
    if group.scale is not None:
        tags["via_ferrata_scale"] = str(group.scale)
    closed = float(_GEOD.inv(start[0], start[1], end[0], end[1])[2]) <= LOOP_MAX_M
    return {
        "osm_type": "w",
        "osm_id": group.osm_id,
        "name": group.name,
        "ref": None,
        "from_name": None,
        "to_name": None,
        "activity": ACTIVITY,
        "geom": {"type": "MultiLineString", "coordinates": parts},
        "geometry_hash": geometry_hash(parts),
        "start_point": {"type": "Point", "coordinates": [start[0], start[1]]},
        "end_point": {"type": "Point", "coordinates": [end[0], end[1]]},
        "is_loop": closed,
        "length_m": max(0, length_m),
        "gap_count": len(gaps),
        "gap_length_m": sum(g.distance_m for g in gaps),
        "osm_direction_reversed": False,
        "direction_confidence": "unknown",
        "marking": None,
        "tags": tags,
        "last_import_run_id": run_id,
    }


def plan_vertical(
    db: Database[Document], groups: Iterable[ViaFerrataGroup], run_id: uuid.UUID
) -> VerticalPlan:
    plan = VerticalPlan()
    groups = list(groups)
    stamp = m.now()
    keys = [("w", g.osm_id) for g in groups]
    existing = _existing(db, m.TRAILS, keys, {"_id": 1, "status": 1, "geometry_hash": 1})
    trail_ops: list[Any] = []
    way_ops: list[Any] = []
    member_ops: list[Any] = []
    trail_ids: list[uuid.UUID] = []
    seen: set[int] = set()
    inserted = updated = 0
    for group in groups:
        relation = RouteRelation(
            id=group.osm_id,
            version=0,
            timestamp=None,
            tags={"name": group.name},
            members=[Member("w", w.id, "") for w in group.ways],
        )
        try:
            route = assemble(relation, {w.id: w for w in group.ways})
        except AssembleError as exc:
            plan.issues.append(("warning", exc.code, group.osm_id, {"name": group.name}))
            continue
        parts = clean_parts(route.parts)
        if not parts:
            continue
        seen.add(group.osm_id)
        fields = _fields(group, parts, int(route.length_m), route.gaps, run_id)
        old = existing.get(("w", group.osm_id))
        if old is None:
            doc = m.new_document(
                m.TRAILS,
                slug=make_slug(group.name, None, None, group.osm_id),
                status="active",
                **fields,
            )
            trail_ops.append(
                UpdateOne({"osm_type": "w", "osm_id": group.osm_id}, {"$setOnInsert": doc}, upsert=True)
            )
            trail_id = doc["_id"]
            inserted += 1
        else:
            trail_id = old["_id"]
            changes = dict(fields)
            if old.get("status") != "hidden":  # a hidden trail stays hidden
                changes.update(status="active", retired_at=None)
            trail_ops.append(UpdateOne({"_id": trail_id}, {"$set": m.touch(changes)}))
            updated += 1
        trail_ids.append(trail_id)
        sequence = 0
        for use in route.way_sequence:
            way = next((w for w in group.ways if w.id == use.way_id), None)
            way_doc = way_document(way) if way is not None else None
            if way_doc is None:
                continue
            way_doc["updated_at"] = stamp
            way_ops.append(ReplaceOne({"_id": use.way_id}, way_doc, upsert=True))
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
    plan.writes.append((m.TRAILS, trail_ops))
    plan.writes.append((m.TRAIL_WAYS, way_ops))
    if trail_ids:
        plan.writes.append((m.TRAIL_WAY_MEMBERS, [DeleteMany({"trail_id": {"$in": trail_ids}})]))
    plan.writes.append((m.TRAIL_WAY_MEMBERS, member_ops))

    retire = [
        UpdateOne({"_id": d["_id"]}, {"$set": {"status": "retired", "retired_at": stamp}})
        for d in db[m.TRAILS].find(
            {"osm_type": "w", "activity": ACTIVITY, "status": "active"},
            {"_id": 1, "osm_id": 1},
        )
        if d["osm_id"] not in seen
    ]
    plan.writes.append((m.TRAILS, retire))
    plan.stats = {
        "via_ferrata_groups": len(groups),
        "via_ferrata_inserted": inserted,
        "via_ferrata_updated": updated,
        "via_ferrata_retired": len(retire),
    }
    return plan

