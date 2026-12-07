"""Determine and fix the direction of an assembled route (issue #127).

The direction in OSM can be opposite to the route name ("A - B" drawn from B to A). It is
decided from the route ends, the `from`/`to` tags and the name, matched offline against the
POIs from #102. Nothing is invented: ends without a match stay `None`.
"""

import re
import unicodedata
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, replace
from typing import Literal, NamedTuple

from pyproj import Geod
from rapidfuzz import fuzz

from montaro_pipelines.osm.assemble import AssembledRoute, Coord, Gap, WayUse
from montaro_pipelines.osm.pois import Poi

Confidence = Literal["high", "low", "unknown"]
Reason = Literal["from_to_tags", "name", "loop", "contradictory", "none"]

#: POI categories that can be the end of a route.
PLACE_CATEGORIES = frozenset(
    {
        "place",
        "alpine_hut",
        "wilderness_hut",
        "shelter",
        "peak",
        "saddle",
        "lake",
        "train_station",
        "bus_stop",
        "parking",
        "waterfall",
        "viewpoint",
        "spring",
    }
)
#: Ends at most this far apart (metres) make a loop.
LOOP_MAX_M = 200
#: A place matches an end if it is at most this far (metres) from it.
MATCH_RADIUS_M = 1000
#: Minimum `token_set_ratio` between a candidate and a place name.
MATCH_MIN_SCORE = 85
#: Tags of a place compared with the candidate.
_NAME_KEYS = ("name", "alt_name", "name:hu")

_NAME_SEPARATOR = re.compile(r"\s+->\s+|\s+[-–—]\s+|[–—→]")
_NON_ALNUM = re.compile(r"[^0-9a-z]+")
_GEOD = Geod(ellps="WGS84")


@dataclass(frozen=True, slots=True)
class DirectionResult:
    reversed: bool
    confidence: Confidence
    reason: Reason
    from_name: str | None
    to_name: str | None


class _Candidate(NamedTuple):
    text: str
    from_tag: bool  # True for `from`/`to` tags, False for a fragment of the name


def normalize(text: str) -> str:
    """No diacritics, lowercase, punctuation turned into spaces."""
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    stripped = "".join(c for c in decomposed if not unicodedata.combining(c))
    return _NON_ALNUM.sub(" ", stripped).strip()


def _distance_m(a: Coord, b: tuple[float, float]) -> float:
    return float(_GEOD.inv(a[0], a[1], b[0], b[1])[2])


def _near_names(end: Coord, places: Iterable[Poi]) -> list[str]:
    """Normalized names of the places within `MATCH_RADIUS_M` of `end`."""
    names: list[str] = []
    for place in places:
        if _distance_m(end, (place.lon, place.lat)) > MATCH_RADIUS_M:
            continue
        for key in _NAME_KEYS:
            value = place.name if key == "name" and place.name else place.tags.get(key)
            if value and (norm := normalize(value)):
                names.append(norm)
    return names


def _matches(candidate: str, names: list[str]) -> bool:
    norm = normalize(candidate)
    if not norm:
        return False
    return any(fuzz.token_set_ratio(norm, name) >= MATCH_MIN_SCORE for name in names)


def _candidates(tags: Mapping[str, str]) -> tuple[_Candidate | None, _Candidate | None]:
    origin = (tags.get("from") or "").strip()
    target = (tags.get("to") or "").strip()
    if origin or target:
        return (
            _Candidate(origin, True) if origin else None,
            _Candidate(target, True) if target else None,
        )
    fragments = [f.strip() for f in _NAME_SEPARATOR.split(tags.get("name") or "")]
    fragments = [f for f in fragments if f]
    if len(fragments) < 2:
        return None, None
    return _Candidate(fragments[0], False), _Candidate(fragments[-1], False)


def decide_direction(
    assembled: AssembledRoute, tags: Mapping[str, str], places: Iterable[Poi]
) -> DirectionResult:
    """Decide whether `assembled` has to be reversed to match its `from`/`to` or name."""
    start = assembled.parts[0][0]
    end = assembled.parts[-1][-1]
    origin, target = _candidates(tags)
    tag_names = (
        origin.text if origin and origin.from_tag else None,
        target.text if target and target.from_tag else None,
    )

    if _distance_m(start, end) <= LOOP_MAX_M:
        return DirectionResult(False, "unknown", "loop", *tag_names)

    nearby = [p for p in places if p.category in PLACE_CATEGORIES]
    start_names = _near_names(start, nearby)
    end_names = _near_names(end, nearby)

    origin_at_start = origin is not None and _matches(origin.text, start_names)
    origin_at_end = origin is not None and _matches(origin.text, end_names)
    target_at_start = target is not None and _matches(target.text, start_names)
    target_at_end = target is not None and _matches(target.text, end_names)

    from_name, to_name = tag_names
    if origin is not None and not origin.from_tag and (origin_at_start or origin_at_end):
        from_name = origin.text
    if target is not None and not target.from_tag and (target_at_start or target_at_end):
        to_name = target.text

    forward = origin_at_start or target_at_end
    backward = origin_at_end or target_at_start
    first = origin or target
    source: Reason = "from_to_tags" if first is not None and first.from_tag else "name"
    confidence: Confidence = "high" if source == "from_to_tags" else "low"

    if forward and backward:
        return DirectionResult(False, "unknown", "contradictory", from_name, to_name)
    if backward:
        return DirectionResult(True, confidence, source, from_name, to_name)
    if forward:
        return DirectionResult(False, confidence, source, from_name, to_name)
    return DirectionResult(False, "unknown", "none", from_name, to_name)


def apply_direction(assembled: AssembledRoute, result: DirectionResult) -> AssembledRoute:
    """Return `assembled` reversed if `result.reversed`; the alternatives stay unchanged.

    Parts, the points of every part and the gaps are reversed; the length does not change.
    The way sequence is reversed too (order and `reversed` flag), to stay consistent.
    """
    if not result.reversed:
        return assembled
    parts = [part[::-1] for part in reversed(assembled.parts)]
    last = len(assembled.parts) - 2
    gaps = [Gap(last - gap.after_part, gap.distance_m) for gap in reversed(assembled.gaps)]
    sequence = [
        WayUse(use.way_id, not use.reversed, use.role) for use in reversed(assembled.way_sequence)
    ]
    return replace(assembled, parts=parts, gaps=gaps, way_sequence=sequence)
