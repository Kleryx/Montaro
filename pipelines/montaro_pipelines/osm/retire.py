"""Retirement of trails and POIs missing from the current extract (issue #190, step 40).

MongoDB translation of the SQL design: instead of `UPDATE ... WHERE NOT IN (...)` over the
loaded rows, the active/retired/hidden OSM documents are read once (only `_id`, `osm_type`,
`osm_id`, `status`) and compared in Python with the ids seen by step 30. The result is a list
of bulk `UpdateOne` operations that the runner applies together with the rest of the import.

Nothing is ever deleted. Hidden trails (editor corrections) are never reactivated; because step
30 sets `status = "active"` on every trail it loads, this step puts a seen hidden trail back to
`hidden`.
"""

import uuid
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

import montaro_api.core.models as m
import structlog
from pymongo import UpdateOne
from pymongo.database import Database

Document = dict[str, Any]
Key = tuple[str, int]

#: Retiring more than this share of the active trails stops the import.
MAX_RETIRED_SHARE = 0.10
#: The threshold applies only when there are more active trails than this.
MIN_ACTIVE_FOR_THRESHOLD = 50

log = structlog.get_logger()


class RetirementThresholdExceeded(RuntimeError):
    """Too many trails would be retired: probably a broken extract, not real deletions."""

    code = "retirement_threshold_exceeded"

    def __init__(self, to_retire: int, active: int) -> None:
        self.to_retire = to_retire
        self.active = active
        super().__init__(
            f"{self.code}: {to_retire} of {active} active trails are missing from the extract "
            f"(limit {MAX_RETIRED_SHARE:.0%}); use --allow-mass-retire to retire them anyway"
        )


@dataclass(slots=True)
class RetirePlan:
    #: `(collection, operations)` in the order they must be applied.
    writes: list[tuple[str, list[UpdateOne]]] = field(default_factory=list)
    #: `(_id, osm_id)` of every reactivated trail.
    reactivated_trails: list[tuple[uuid.UUID, int]] = field(default_factory=list)
    reactivated_pois: list[tuple[str, int]] = field(default_factory=list)
    stats: dict[str, int] = field(default_factory=dict)


def _docs(db: Database[Document], collection: str, status: str, osm_types: Iterable[str] | None):
    query: Document = {"status": status}
    if osm_types is not None:
        query["osm_type"] = {"$in": list(osm_types)}
    return db[collection].find(query, {"_id": 1, "osm_type": 1, "osm_id": 1})


def _classify(
    db: Database[Document],
    collection: str,
    seen: set[Key],
    osm_types: Iterable[str] | None,
) -> tuple[list[Document], list[Document], list[Document], int]:
    """`(to_retire, to_reactivate, to_keep_hidden, active_count)` for one collection."""
    to_retire: list[Document] = []
    active = 0
    for doc in _docs(db, collection, "active", osm_types):
        active += 1
        if (doc["osm_type"], doc["osm_id"]) not in seen:
            to_retire.append(doc)
    to_reactivate = [
        doc
        for doc in _docs(db, collection, "retired", osm_types)
        if (doc["osm_type"], doc["osm_id"]) in seen
    ]
    # Step 30 reactivates every document it loads: a hidden one must stay hidden.
    to_keep_hidden = [
        doc
        for doc in _docs(db, collection, "hidden", osm_types)
        if (doc["osm_type"], doc["osm_id"]) in seen
    ]
    return to_retire, to_reactivate, to_keep_hidden, active


def threshold_exceeded(to_retire: int, active: int) -> bool:
    return active > MIN_ACTIVE_FOR_THRESHOLD and to_retire > active * MAX_RETIRED_SHARE


def plan_retirement(
    db: Database[Document],
    seen_trails: set[Key],
    seen_pois: set[Key],
    *,
    allow_mass_retire: bool = False,
    now: datetime | None = None,
) -> RetirePlan:
    """Plans the retirements and reactivations; raises `RetirementThresholdExceeded`."""
    stamp = now or m.now()
    plan = RetirePlan()

    retire, reactivate, hidden, active = _classify(db, m.TRAILS, seen_trails, ("r",))
    if threshold_exceeded(len(retire), active):
        if not allow_mass_retire:
            raise RetirementThresholdExceeded(len(retire), active)
        log.warning(
            "osm_mass_retire_allowed", to_retire=len(retire), active=active, option="allow"
        )
    trail_ops: list[UpdateOne] = [
        UpdateOne({"_id": d["_id"]}, {"$set": {"status": "retired", "retired_at": stamp}})
        for d in retire
    ]
    trail_ops += [
        UpdateOne({"_id": d["_id"]}, {"$set": {"status": "active", "retired_at": None}})
        for d in reactivate
    ]
    trail_ops += [UpdateOne({"_id": d["_id"]}, {"$set": {"status": "hidden"}}) for d in hidden]
    plan.writes.append((m.TRAILS, trail_ops))
    plan.reactivated_trails = [(d["_id"], d["osm_id"]) for d in reactivate]
    plan.stats["retired"] = len(retire)
    plan.stats["reactivated"] = len(reactivate)

    p_retire, p_reactivate, _, _ = _classify(db, m.POIS, seen_pois, None)
    poi_ops: list[UpdateOne] = [
        UpdateOne({"_id": d["_id"]}, {"$set": {"status": "retired", "retired_at": stamp}})
        for d in p_retire
    ]
    poi_ops += [
        UpdateOne({"_id": d["_id"]}, {"$set": {"status": "active", "retired_at": None}})
        for d in p_reactivate
    ]
    plan.writes.append((m.POIS, poi_ops))
    plan.reactivated_pois = [(d["osm_type"], d["osm_id"]) for d in p_reactivate]
    plan.stats["pois_retired"] = len(p_retire)
    plan.stats["pois_reactivated"] = len(p_reactivate)
    return plan
