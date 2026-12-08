"""MTB difficulty of the MTB and cycling trails (issue #221, step 55).

`tags.mtb_scale_max` is the highest `mtb:scale` found on the relation and on its member ways
(0-6), `tags.mtb_scale_uphill_max` the same for `mtb:scale:uphill` (0-5). A trail without the
tag has no key at all: the difficulty is never deduced from other tags. A value is read as its
integer part, so OSM's `1+` and `2-` count as 1 and 2; anything else is ignored.
"""

import re
from collections.abc import Iterable, Mapping
from typing import Any

from pymongo import UpdateOne

from montaro_pipelines.osm.model import RouteRelation, Way

MTB_ACTIVITIES = frozenset({"mtb", "bicycle"})
SCALE_MAX = 6
UPHILL_MAX = 5
_VALUE = re.compile(r"^\s*([0-9])\s*[+-]?\s*$")

SCALE_KEY = "mtb_scale_max"
UPHILL_KEY = "mtb_scale_uphill_max"


def parse_scale(value: str | None, maximum: int) -> int | None:
    """The scale grade of an OSM value, or `None` when missing or not a grade."""
    if value is None:
        return None
    match = _VALUE.match(value)
    if match is None:
        return None
    grade = int(match.group(1))
    return grade if grade <= maximum else None


def _highest(values: Iterable[str | None], maximum: int) -> int | None:
    grades = [g for g in (parse_scale(v, maximum) for v in values) if g is not None]
    return max(grades) if grades else None


def scale_maxima(
    relation: RouteRelation, ways: Mapping[int, Way]
) -> dict[str, int]:
    """`{"mtb_scale_max": n, "mtb_scale_uphill_max": n}` with only the keys that have a value."""
    member_ways = [ways[m.ref] for m in relation.members if m.type == "w" and m.ref in ways]
    found: dict[str, int | None] = {
        SCALE_KEY: _highest(
            [relation.tags.get("mtb:scale"), *(w.tags.get("mtb:scale") for w in member_ways)],
            SCALE_MAX,
        ),
        UPHILL_KEY: _highest(
            [
                relation.tags.get("mtb:scale:uphill"),
                *(w.tags.get("mtb:scale:uphill") for w in member_ways),
            ],
            UPHILL_MAX,
        ),
    }
    return {key: grade for key, grade in found.items() if grade is not None}


def plan_mtb(trails: Iterable[Any], ways: Mapping[int, Way]) -> tuple[list[UpdateOne], int]:
    """Updates of `tags.mtb_scale*` for the prepared MTB and cycling trails.

    The operations are keyed by `(osm_type, osm_id)`, so they apply after step 30 has queued the
    insert of a new trail. A missing grade `$unset`s the key, so a grade removed in OSM
    disappears at the next import. Returns the operations and how many trails have a grade.
    """
    ops: list[UpdateOne] = []
    graded = 0
    for prepared in trails:
        if prepared.activity not in MTB_ACTIVITIES:
            continue
        maxima = scale_maxima(prepared.relation, ways)
        graded += bool(maxima)
        update: dict[str, Any] = {}
        if maxima:
            update["$set"] = {f"tags.{key}": grade for key, grade in maxima.items()}
        missing = {f"tags.{k}": "" for k in (SCALE_KEY, UPHILL_KEY) if k not in maxima}
        if missing:
            update["$unset"] = missing
        ops.append(UpdateOne({"osm_type": "r", "osm_id": prepared.relation.id}, update))
    return ops, graded
