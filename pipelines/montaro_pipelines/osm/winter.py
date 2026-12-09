"""Winter tags of the ski-touring and snowshoe trails (issue #222, step 56).

For the `ski_touring` and `snowshoe` trails the relation's `piste:difficulty` and
`piste:grooming` are kept in `tags` (only when present) and `tags.winter` is set to `true`. The
value is read from the relation first, then from the first member way that has it. Nothing is
deduced or computed from other tags, and no avalanche risk is derived. Summer trails never get
`tags.winter`; a tag removed in OSM is `$unset` at the next import.
"""

from collections.abc import Iterable, Mapping
from typing import Any

from pymongo import UpdateOne

from montaro_pipelines.osm.model import RouteRelation, Way

WINTER_ACTIVITIES = frozenset({"ski_touring", "snowshoe"})
KEPT_TAGS = ("piste:difficulty", "piste:grooming")
WINTER_KEY = "winter"
_MAX_LENGTH = 40


def clean_value(value: str | None) -> str | None:
    """A tag value as kept: trimmed and lower-cased; empty or very long values are dropped."""
    if value is None:
        return None
    text = value.strip().lower()
    return text if text and len(text) <= _MAX_LENGTH else None


def winter_tags(relation: RouteRelation, ways: Mapping[int, Way]) -> dict[str, str]:
    """The kept `piste:*` tags that have a value, from the relation or else its member ways."""
    member_ways = [ways[m.ref] for m in relation.members if m.type == "w" and m.ref in ways]
    found: dict[str, str] = {}
    for key in KEPT_TAGS:
        for source in (relation.tags, *(w.tags for w in member_ways)):
            value = clean_value(source.get(key))
            if value is not None:
                found[key] = value
                break
    return found


def plan_winter(trails: Iterable[Any], ways: Mapping[int, Way]) -> tuple[list[UpdateOne], int]:
    """Updates of `tags.winter` and `tags.piste:*` for the prepared winter trails.

    Keyed by `(osm_type, osm_id)`, so they apply after step 30 queued the insert of a new trail.
    Returns the operations and how many trails have a difficulty or a grooming tag.
    """
    ops: list[UpdateOne] = []
    tagged = 0
    for prepared in trails:
        if prepared.activity not in WINTER_ACTIVITIES:
            continue
        kept = winter_tags(prepared.relation, ways)
        tagged += bool(kept)
        update: dict[str, Any] = {
            "$set": {f"tags.{WINTER_KEY}": True, **{f"tags.{k}": v for k, v in kept.items()}}
        }
        missing = {f"tags.{k}": "" for k in KEPT_TAGS if k not in kept}
        if missing:
            update["$unset"] = missing
        ops.append(UpdateOne({"osm_type": "r", "osm_id": prepared.relation.id}, update))
    return ops, tagged
