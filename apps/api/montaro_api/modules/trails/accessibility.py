"""Accessibility for people with reduced mobility, from OpenStreetMap tags only.

A trail passes the `wheelchair=true` filter when it is tagged `wheelchair=yes`, or when all its
sections are, or when all its sections are paved, smooth, without steps and not steeper than 8%.
A missing tag never counts as a pass.
"""

import re
from typing import Any

from pyproj import Geod

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.trails.schemas import Accessibility, LengthByValue

PAVED_SURFACES = ("asphalt", "paved", "concrete", "paving_stones", "compacted", "fine_gravel")
SMOOTH_VALUES = ("excellent", "good", "intermediate")
MAX_INCLINE_PCT = 8
# "6", "6%", "-6.5 %": a number from 0 to 8 (the sign is the direction), nothing else.
_INCLINE_OK = r"^-?([0-7](\.[0-9]+)?|8(\.0+)?)\s*%?$"
_INCLINE_NUMBER = re.compile(r"^(-?\d+(?:\.\d+)?)\s*%?$")
UNKNOWN = "unknown"
_GEOD = Geod(ellps="WGS84")

_PHYSICALLY_OK: Document = {
    "tags.surface": {"$in": list(PAVED_SURFACES)},
    "tags.smoothness": {"$in": list(SMOOTH_VALUES)},
    "tags.highway": {"$ne": "steps"},
    "$or": [{"tags.incline": None}, {"tags.incline": {"$regex": _INCLINE_OK}}],
}
_WHEELCHAIR_YES: Document = {"tags.wheelchair": "yes"}


async def _trails_where_all_ways(db: Database, way_filter: Document) -> set[Any]:
    """Trails with at least one section, all of whose sections match `way_filter`."""
    good = await db[m.TRAIL_WAYS].distinct("_id", way_filter)
    if not good:
        return set()
    candidates = await db[m.TRAIL_WAY_MEMBERS].distinct("trail_id", {"way_id": {"$in": good}})
    if not candidates:
        return set()
    spoiled = await db[m.TRAIL_WAY_MEMBERS].distinct(
        "trail_id", {"trail_id": {"$in": candidates}, "way_id": {"$nin": good}}
    )
    return set(candidates) - set(spoiled)


async def wheelchair_condition(db: Database) -> Document:
    """The `$and` condition of the `wheelchair=true` filter."""
    ids = await _trails_where_all_ways(db, _WHEELCHAIR_YES)
    ids |= await _trails_where_all_ways(db, _PHYSICALLY_OK)
    return {"$or": [{"tags.wheelchair": "yes"}, {"_id": {"$in": list(ids)}}]}


def parse_incline(value: Any) -> float | None:
    """The steepness of a way in percent (always positive); `None` for `up`, `down` or no value."""
    if not isinstance(value, str):
        return None
    found = _INCLINE_NUMBER.match(value.strip())
    return abs(float(found.group(1))) if found else None


def _way_length_m(geom: Document | None) -> float:
    coords = (geom or {}).get("coordinates") or []
    if len(coords) < 2:
        return 0.0
    return float(sum(_GEOD.line_lengths([c[0] for c in coords], [c[1] for c in coords])))


def _by_value(ways: list[tuple[Document, float]], tag: str) -> list[LengthByValue]:
    totals: dict[str, float] = {}
    for way, length in ways:
        value = (way.get("tags") or {}).get(tag) or UNKNOWN
        totals[value] = totals.get(value, 0.0) + length
    ordered = sorted(totals.items(), key=lambda item: (item[0] == UNKNOWN, -item[1], item[0]))
    return [LengthByValue(value=value, length_m=round(length)) for value, length in ordered]


def _wheelchair(trail: Document, ways: list[Document]) -> str:
    own = (trail.get("tags") or {}).get("wheelchair")
    if own in ("yes", "limited", "no"):
        return str(own)
    values = [(way.get("tags") or {}).get("wheelchair") for way in ways]
    if not values:
        return UNKNOWN
    if all(value == "yes" for value in values):
        return "yes"
    if "no" in values:
        return "no"
    if "limited" in values:
        return "limited"
    return UNKNOWN


async def trail_accessibility(db: Database, trail: Document) -> Accessibility:
    members = (
        await db[m.TRAIL_WAY_MEMBERS]
        .find({"trail_id": trail["_id"]})
        .sort("sequence", 1)
        .to_list(None)
    )
    way_docs = {
        way["_id"]: way
        for way in await db[m.TRAIL_WAYS]
        .find({"_id": {"$in": [member["way_id"] for member in members]}})
        .to_list(None)
    }
    ways = [way_docs[member["way_id"]] for member in members if member["way_id"] in way_docs]
    measured = [(way, _way_length_m(way.get("geom"))) for way in ways]
    inclines = [
        incline
        for way in ways
        if (incline := parse_incline((way.get("tags") or {}).get("incline"))) is not None
    ]
    highways = [(way.get("tags") or {}).get("highway") for way in ways]
    if any(value == "steps" for value in highways):
        has_steps: bool | None = True
    elif ways and all(highways):
        has_steps = False
    else:
        has_steps = None
    return Accessibility(
        wheelchair=_wheelchair(trail, ways),  # type: ignore[arg-type]
        surfaces=_by_value(measured, "surface"),
        smoothness=_by_value(measured, "smoothness"),
        max_incline_pct=round(max(inclines), 1) if inclines else None,
        has_steps=has_steps,
    )
