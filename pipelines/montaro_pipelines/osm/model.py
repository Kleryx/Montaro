"""Modelul datelor OSM extrase pentru trasee (issue #69)."""

from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

MemberType = Literal["n", "w", "r"]


@dataclass(frozen=True, slots=True)
class Member:
    type: MemberType
    ref: int
    role: str


@dataclass(slots=True)
class RouteRelation:
    id: int
    version: int
    timestamp: datetime | None
    tags: dict[str, str]
    members: list[Member]
    #: Ids ale potecilor membre care lipsesc din extras (la graniță).
    missing_way_ids: list[int] = field(default_factory=list)


@dataclass(slots=True)
class Way:
    id: int
    node_ids: list[int]
    #: Perechi `(lon, lat)`, în ordinea nodurilor; nodurile fără locație sunt omise.
    coords: list[tuple[float, float]]
    tags: dict[str, str]


@dataclass(slots=True)
class ExtractStats:
    relations_by_route: dict[str, int] = field(default_factory=dict)
    ways: int = 0
    missing_ways: int = 0


@dataclass(slots=True)
class ExtractResult:
    relations: list[RouteRelation]
    ways: dict[int, Way]
    stats: ExtractStats
