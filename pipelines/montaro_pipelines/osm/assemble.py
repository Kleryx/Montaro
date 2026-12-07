"""Asamblează geometria unui traseu din potecile relației OSM (issue #101).

Geometria se asamblează fidel: golurile nu se completează cu segmente inventate, ci se raportează.
Direcția traseului nu se determină aici (vine în #127).
"""

from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any, NamedTuple

from pyproj import Geod

from montaro_pipelines.osm.model import RouteRelation, Way

Coord = tuple[float, float]

#: Rolurile care alcătuiesc traseul principal.
PRIMARY_ROLES = frozenset({"", "main", "forward", "backward", "route"})
#: Rolurile secundare: merg în `alternatives` și nu intră în lungime.
SECONDARY_ROLES = frozenset({"alternative", "excursion", "approach", "connection"})

_GEOD = Geod(ellps="WGS84")


class Gap(NamedTuple):
    """Golul dintre porțiunea `after_part` și următoarea, în metri (rotunjit)."""

    after_part: int
    distance_m: int


class WayUse(NamedTuple):
    way_id: int
    reversed: bool
    role: str


class AssemblyWarning(NamedTuple):
    code: str
    details: dict[str, Any]


@dataclass(slots=True)
class AssembledRoute:
    parts: list[list[Coord]]
    alternatives: list[list[Coord]]
    gaps: list[Gap]
    way_sequence: list[WayUse]
    warnings: list[AssemblyWarning]
    length_m: int


class AssembleError(Exception):
    """Relația nu se poate asambla; traseul se sare și se raportează."""

    def __init__(self, code: str, relation_id: int) -> None:
        super().__init__(f"{code} (relația {relation_id})")
        self.code = code
        self.relation_id = relation_id


@dataclass(slots=True)
class _Item:
    index: int
    way: Way
    role: str
    used: bool = False

    @property
    def ends(self) -> tuple[int, int]:
        return self.way.node_ids[0], self.way.node_ids[-1]


@dataclass(slots=True)
class _Part:
    coords: list[Coord] = field(default_factory=list)
    end_node: int = 0


def _distance_m(a: Coord, b: Coord) -> float:
    return float(_GEOD.inv(a[0], a[1], b[0], b[1])[2])


def _line_length_m(coords: list[Coord]) -> float:
    return float(_GEOD.line_length([c[0] for c in coords], [c[1] for c in coords]))


def _touches(item: _Item, node: int) -> bool:
    return node in item.ends


def _start_orientation(first: _Item, others: list[_Item]) -> bool:
    """`True` dacă prima potecă a unei porțiuni se inversează, ca să se lege de următoarea.

    Se uită la prima potecă nefolosită (în ordinea membrilor) care atinge un capăt al ei;
    dacă niciuna, potecă rămâne așa cum e în OSM.
    """
    start, end = first.ends
    for other in others:
        if other.used or other is first:
            continue
        if _touches(other, end):
            return False
        if _touches(other, start):
            return True
    return False


def _append(part: _Part, item: _Item, reverse: bool) -> None:
    node_ids = item.way.node_ids[::-1] if reverse else item.way.node_ids
    coords = item.way.coords[::-1] if reverse else item.way.coords
    if part.coords and coords and coords[0] == part.coords[-1]:
        coords = coords[1:]  # nodul comun nu se repetă
    part.coords.extend(coords)
    part.end_node = node_ids[-1]
    item.used = True


def assemble(relation: RouteRelation, ways: Mapping[int, Way]) -> AssembledRoute:
    """Asamblează `relation` din `ways`; `AssembleError("empty_geometry")` dacă nu rămâne nimic."""
    warnings: list[AssemblyWarning] = []
    items: list[_Item] = []
    alternatives: list[list[Coord]] = []

    for index, member in enumerate(relation.members):
        known = member.role in PRIMARY_ROLES or member.role in SECONDARY_ROLES
        if not known:
            warnings.append(
                AssemblyWarning(
                    "ignored_role", {"type": member.type, "ref": member.ref, "role": member.role}
                )
            )
            continue
        if member.type != "w":
            continue
        way = ways.get(member.ref)
        if way is None or len(way.node_ids) < 2:
            warnings.append(AssemblyWarning("missing_way", {"way_id": member.ref}))
            continue
        if member.role in SECONDARY_ROLES:
            if len(way.coords) >= 2:
                alternatives.append(list(way.coords))
            continue
        items.append(_Item(index, way, member.role))

    built: list[_Part] = []
    sequence: list[WayUse] = []
    current: _Part | None = None

    def next_unused() -> _Item | None:
        return next((i for i in items if not i.used), None)

    while (nxt := next_unused()) is not None:
        link: _Item | None
        if current is not None and _touches(nxt, current.end_node):
            link = nxt
        elif current is not None:
            candidates = [i for i in items if not i.used and _touches(i, current.end_node)]
            link = candidates[0] if candidates else None
            if link is not None:
                if len(candidates) > 1:
                    warnings.append(
                        AssemblyWarning(
                            "branch",
                            {
                                "at_node": current.end_node,
                                "way_ids": [c.way.id for c in candidates],
                                "chosen": link.way.id,
                            },
                        )
                    )
                warnings.append(
                    AssemblyWarning(
                        "member_order_fixed", {"way_id": link.way.id, "expected": nxt.way.id}
                    )
                )
        else:
            link = None

        if link is not None and current is not None:
            reverse = link.ends[0] != current.end_node
            _append(current, link, reverse)
            sequence.append(WayUse(link.way.id, reverse, link.role))
            continue

        # Prima potecă sau gol: începe o porțiune nouă cu următoarea potecă nefolosită.
        reverse = _start_orientation(nxt, items)
        current = _Part()
        built.append(current)
        _append(current, nxt, reverse)
        sequence.append(WayUse(nxt.way.id, reverse, nxt.role))

    parts = [p.coords for p in built if len(p.coords) >= 2]
    if not parts:
        raise AssembleError("empty_geometry", relation.id)

    gaps = [
        Gap(i, round(_distance_m(parts[i][-1], parts[i + 1][0]))) for i in range(len(parts) - 1)
    ]
    length_m = round(sum(_line_length_m(p) for p in parts))
    return AssembledRoute(
        parts=parts,
        alternatives=alternatives,
        gaps=gaps,
        way_sequence=sequence,
        warnings=warnings,
        length_m=length_m,
    )
