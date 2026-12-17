"""Asamblează geometria unui traseu din potecile relației OSM (issue #101).

Geometria se asamblează fidel: golurile nu se completează cu segmente inventate, ci se raportează.
Direcția traseului nu se determină aici (vine în #127).
"""

import math
from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any, NamedTuple

from pyproj import Geod
from shapely.geometry import LineString, Point
from shapely.ops import unary_union

from montaro_pipelines.osm.model import RouteRelation, Way

Coord = tuple[float, float]

#: Rolurile care alcătuiesc traseul principal.
PRIMARY_ROLES = frozenset({"", "main", "forward", "backward", "route"})
#: Rolurile secundare: merg în `alternatives` și nu intră în lungime.
SECONDARY_ROLES = frozenset({"alternative", "excursion", "approach", "connection"})

_GEOD = Geod(ellps="WGS84")
#: Cât de aproape de traseu (în grade, ~5 m) trebuie să fie capetele unei variante scurte.
_BRANCH_TOLERANCE_DEG = 0.00005
#: Cea mai lungă bucată care se mai socotește variantă scurtă (pornește și revine pe traseu).
_BRANCH_MAX_M = 500

#: Câte porțiuni se încearcă drept prima când se caută ordinea cu golurile cele mai mici.
_MAX_STARTS = 40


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
    start_node: int = 0
    end_node: int = 0
    uses: list[WayUse] = field(default_factory=list)

    def reversed(self) -> "_Part":
        return _Part(
            self.coords[::-1],
            self.end_node,
            self.start_node,
            [WayUse(u.way_id, not u.reversed, u.role) for u in reversed(self.uses)],
        )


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
    if not part.coords:
        part.start_node = node_ids[0]
    if part.coords and coords and coords[0] == part.coords[-1]:
        coords = coords[1:]  # nodul comun nu se repetă
    part.coords.extend(coords)
    part.end_node = node_ids[-1]
    part.uses.append(WayUse(item.way.id, reverse, item.role))
    item.used = True


def _join(a: _Part, b: _Part) -> _Part:
    """`a` urmat de `b`, când `b` începe în nodul în care se termină `a`."""
    return _Part(a.coords + b.coords[1:], a.start_node, b.end_node, a.uses + b.uses)


def _merge_touching(parts: list[_Part]) -> list[_Part]:
    """Leagă porțiunile care au un capăt comun, oricare ar fi ordinea lor în relație.

    Asamblarea leagă potecile doar înainte, de la capătul porțiunii curente; o potecă ce se leagă
    de începutul porțiunii pornește una nouă. Fără pasul acesta apar goluri care nu există în OSM
    și salturi în profilul de altitudine.
    """
    parts = list(parts)
    joined = True
    while joined:
        joined = False
        for i in range(len(parts)):
            for j in range(len(parts)):
                if i == j:
                    continue
                a, b = parts[i], parts[j]
                if a.start_node == a.end_node or b.start_node == b.end_node:
                    continue  # o buclă închisă rămâne cum e
                if a.end_node == b.start_node:
                    new = _join(a, b)
                elif a.end_node == b.end_node:
                    new = _join(a, b.reversed())
                elif a.start_node == b.end_node:
                    new = _join(b, a)
                elif a.start_node == b.start_node:
                    new = _join(b.reversed(), a)
                else:
                    continue
                parts[i] = new
                del parts[j]
                joined = True
                break
            if joined:
                break
    return parts


def _near_m(a: Coord, b: Coord) -> float:
    """Distanța aproximativă (plan local); destul de bună ca să compare goluri, și rapidă."""
    lat = math.radians((a[1] + b[1]) / 2)
    return math.hypot((a[0] - b[0]) * 111_320 * math.cos(lat), (a[1] - b[1]) * 110_540)


def _total_gap_m(parts: list[_Part]) -> float:
    return sum(_near_m(parts[i].coords[-1], parts[i + 1].coords[0]) for i in range(len(parts) - 1))


def _greedy_from(first: _Part, rest: list[_Part]) -> list[_Part]:
    ordered, rest = [first], list(rest)
    while rest:
        tail = ordered[-1].coords[-1]
        _, index, flip = min(
            (_near_m(tail, p.coords[k]), i, k == -1) for i, p in enumerate(rest) for k in (0, -1)
        )
        part = rest.pop(index)
        ordered.append(part.reversed() if flip else part)
    return ordered


def _order_by_proximity(parts: list[_Part]) -> list[_Part]:
    """Pune porțiunile una după alta astfel încât golurile dintre ele să fie cât mai mici.

    Se încearcă fiecare porțiune, în ambele sensuri, ca prima, iar restul se leagă de capătul cel
    mai apropiat. Se păstrează ordinea din relație dacă nicio variantă nu are goluri mai mici.
    Golurile reale din OSM rămân goluri; nu se inventează nimic.
    """
    if len(parts) < 2:
        return parts
    best, best_gap = parts, _total_gap_m(parts)
    # Cu foarte multe porțiuni se încearcă doar primele, ca importul să rămână rapid.
    for i, first in enumerate(parts[:_MAX_STARTS]):
        rest = parts[:i] + parts[i + 1 :]
        for start in (first, first.reversed()):
            candidate = _greedy_from(start, rest)
            gap = _total_gap_m(candidate)
            if gap < best_gap - 1:
                best, best_gap = candidate, gap
    return best


def _split_side_branches(
    parts: list[_Part], warnings: list[AssemblyWarning]
) -> tuple[list[_Part], list[list[Coord]]]:
    """Separă bucățile scurte care pornesc și se întorc pe traseu: variante, nu continuări.

    Când relația OSM are ambele laturi ale unei bifurcații mici (sau o potecă trecută de două ori),
    a doua latură ar ajunge ca bucată separată la coada traseului, după final, cu salt înapoi pe
    hartă și în profil. Bucata se păstrează ca variantă (`alternatives`), nu se șterge și nu se
    inventează nimic.
    """
    if len(parts) < 2:
        return parts, []
    order = sorted(range(len(parts)), key=lambda i: -_line_length_m(parts[i].coords))
    kept: list[int] = []
    side: list[int] = []
    for i in order:
        if not kept:
            kept.append(i)
            continue
        main = unary_union([LineString(parts[j].coords) for j in kept])
        coords = parts[i].coords
        ends_on_route = all(
            main.distance(Point(c)) <= _BRANCH_TOLERANCE_DEG for c in (coords[0], coords[-1])
        )
        length = _line_length_m(coords)
        main_length = sum(_line_length_m(parts[j].coords) for j in kept)
        if ends_on_route and length <= min(_BRANCH_MAX_M, 0.1 * main_length):
            warnings.append(
                AssemblyWarning(
                    "side_branch",
                    {"way_ids": [u.way_id for u in parts[i].uses], "length_m": round(length)},
                )
            )
            side.append(i)
            continue
        kept.append(i)
    return [parts[i] for i in sorted(kept)], [parts[i].coords for i in sorted(side)]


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
            continue

        # Prima potecă sau gol: începe o porțiune nouă cu următoarea potecă nefolosită.
        reverse = _start_orientation(nxt, items)
        current = _Part()
        built.append(current)
        _append(current, nxt, reverse)

    merged = _merge_touching([p for p in built if len(p.coords) >= 2])
    main_parts, side_branches = _split_side_branches(merged, warnings)
    alternatives.extend(side_branches)
    kept = _order_by_proximity(main_parts)
    parts = [p.coords for p in kept]
    sequence = [use for p in kept for use in p.uses]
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
