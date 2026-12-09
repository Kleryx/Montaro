"""Extrage din PBF relațiile de traseu și potecile lor (două treceri PyOsmium, issue #69)."""

from collections import Counter
from pathlib import Path

import osmium

from montaro_pipelines.osm.model import (
    ExtractResult,
    ExtractStats,
    Member,
    MemberType,
    RouteRelation,
    Way,
)

ROUTE_TYPES = frozenset({"hiking", "foot", "mtb", "bicycle", "running", "ski", "piste"})
RELATION_TYPES = frozenset({"route", "superroute"})
WAY_TAGS = frozenset(
    {
        "highway",
        "sac_scale",
        "trail_visibility",
        "surface",
        "smoothness",
        "width",
        "incline",
        "wheelchair",
        "dog",
        "access",
        "foot",
        "bicycle",
        "mtb:scale",
        "mtb:scale:uphill",
        "piste:type",
        "piste:difficulty",
        "piste:grooming",
        "via_ferrata_scale",
        "name",
    }
)
_MEMBER_TYPES: dict[str, MemberType] = {"n": "n", "w": "w", "r": "r"}


def _to_relation(obj: object) -> RouteRelation | None:
    """Relația cu `route` din listă (altfel `None`)."""
    if not isinstance(obj, osmium.osm.Relation):
        return None
    tags = {tag.k: tag.v for tag in obj.tags}
    if tags.get("route") not in ROUTE_TYPES:
        return None
    return RouteRelation(
        id=obj.id,
        version=obj.version,
        timestamp=obj.timestamp if obj.timestamp else None,
        tags=tags,
        members=[Member(_MEMBER_TYPES[m.type], m.ref, m.role) for m in obj.members],
    )


def _relations(pbf_path: Path) -> list[RouteRelation]:
    """Prima trecere: relațiile cu `route` din listă și copiii superrutelor.

    Un copil al unei superrute se păstrează chiar fără `type=route`, dacă `route` e în listă.
    """
    typed: dict[int, RouteRelation] = {}
    others: dict[int, RouteRelation] = {}
    superroute_children: set[int] = set()
    for obj in osmium.FileProcessor(pbf_path, osmium.osm.RELATION):
        relation = _to_relation(obj)
        if relation is None:
            continue
        kind = relation.tags.get("type")
        if kind in RELATION_TYPES:
            typed[relation.id] = relation
        else:
            others[relation.id] = relation
        if kind == "superroute":
            superroute_children.update(m.ref for m in relation.members if m.type == "r")
    typed.update({i: r for i, r in others.items() if i in superroute_children})
    return sorted(typed.values(), key=lambda r: r.id)


def _ways(pbf_path: Path, wanted: set[int]) -> dict[int, Way]:
    """A doua trecere: potecile membre, cu coordonate (`flex_mem`) și etichetele permise."""
    ways: dict[int, Way] = {}
    if not wanted:
        return ways
    processor = osmium.FileProcessor(pbf_path, osmium.osm.NODE | osmium.osm.WAY)
    for obj in processor.with_locations("flex_mem"):
        if not isinstance(obj, osmium.osm.Way) or obj.id not in wanted:
            continue
        coords = [(n.lon, n.lat) for n in obj.nodes if n.location.valid()]
        ways[obj.id] = Way(
            id=obj.id,
            node_ids=[n.ref for n in obj.nodes],
            coords=coords,
            tags={tag.k: tag.v for tag in obj.tags if tag.k in WAY_TAGS},
        )
    return ways


def extract(pbf_path: str | Path) -> ExtractResult:
    """Citește doar relațiile de traseu și potecile lor din `pbf_path`."""
    path = Path(pbf_path)
    relations = _relations(path)
    wanted = {m.ref for relation in relations for m in relation.members if m.type == "w"}
    ways = _ways(path, wanted)
    for relation in relations:
        relation.missing_way_ids = sorted(
            {m.ref for m in relation.members if m.type == "w" and m.ref not in ways}
        )
    stats = ExtractStats(
        relations_by_route=dict(Counter(r.tags["route"] for r in relations)),
        ways=len(ways),
        missing_ways=len(wanted - ways.keys()),
    )
    return ExtractResult(relations=relations, ways=ways, stats=stats)
