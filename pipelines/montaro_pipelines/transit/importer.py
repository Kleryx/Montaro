"""Import of a timetable into MongoDB: stations, trips and the stations near each trail.

MongoDB translation of the SQL steps of #196: the atomic replacement of an operator's data is
"insert the new trips tagged with the run id, then delete that operator's trips of other runs",
so a failed import leaves the previous data in place and a repeat never duplicates it.
"""

import math
import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.text import normalize
from montaro_api.modules.transit.models import (
    MATCH_THRESHOLD,
    MAX_STATION_DISTANCE_M,
    TRAIL_TRANSIT,
    TRANSIT_STATIONS,
    TRANSIT_TRIPS,
)
from pymongo.database import Database
from rapidfuzz import fuzz

from montaro_pipelines.common.db import insert_batched
from montaro_pipelines.common.runs import add_issue
from montaro_pipelines.transit.parser import Timetable

Document = dict[str, Any]
EARTH_RADIUS_M = 6_371_008.8


@dataclass(slots=True)
class PoiRef:
    id: uuid.UUID
    name: str
    norm: str
    geom: Document


def haversine_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    lon1, lat1, lon2, lat2 = map(math.radians, (*a, *b))
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(h))


def load_station_pois(db: Database[Document]) -> list[PoiRef]:
    cursor = db[m.POIS].find({"category": "train_station", "status": "active"})
    return [
        PoiRef(p["_id"], p.get("name") or "", p.get("name_normalized") or "", p["geom"])
        for p in cursor
        if p.get("name") and p.get("geom")
    ]


def match_station(norm: str, pois: list[PoiRef]) -> tuple[PoiRef | None, list[PoiRef]]:
    """(match, candidates). Equal normalised names win over similar ones; several candidates
    at the same level mean no match (the caller reports `ambiguous_station`)."""
    if not norm:
        return None, []
    exact = [p for p in pois if p.norm == norm]
    candidates = exact or [
        p for p in pois if fuzz.token_set_ratio(norm, p.norm) >= MATCH_THRESHOLD
    ]
    return (candidates[0] if len(candidates) == 1 else None), candidates


def import_timetable(
    db: Database[Document], run_id: uuid.UUID, timetable: Timetable, operator: str
) -> dict[str, Any]:
    stats: dict[str, Any] = {"operator": operator}
    for code, details in timetable.issues:
        add_issue(db, run_id, "warning", code, details=details)

    # Stations by code; the first spelling of a name wins, other spellings are reported.
    names: dict[str, str] = {}
    for train in timetable.trains:
        for stop in train.stops:
            if not stop.code.isdigit():
                add_issue(
                    db, run_id, "warning", "non_numeric_station_code",
                    details={"code": stop.code, "name": stop.name},
                )  # fmt: skip
            first = names.setdefault(stop.code, stop.name)
            if first != stop.name and normalize(first) != normalize(stop.name):
                add_issue(
                    db, run_id, "info", "station_name_variant",
                    details={"code": stop.code, "names": [first, stop.name]},
                )  # fmt: skip

    pois = load_station_pois(db)
    station_ids: dict[str, uuid.UUID] = {}
    matched = ambiguous = 0
    for code, name in names.items():
        norm = normalize(name) or ""
        poi, candidates = match_station(norm, pois)
        if poi is None and len(candidates) > 1:
            ambiguous += 1
            add_issue(
                db, run_id, "warning", "ambiguous_station",
                details={"code": code, "name": name, "candidates": [str(c.id) for c in candidates]},
            )  # fmt: skip
        matched += poi is not None
        fields = {
            "name": name,
            "name_normalized": norm,
            "poi_id": poi.id if poi else None,
            "geom": poi.geom if poi else None,
        }
        existing = db[TRANSIT_STATIONS].find_one_and_update(
            {"code": code}, {"$set": fields}, projection={"_id": 1}
        )
        if existing is None:
            doc = {"_id": uuid.uuid4(), "code": code, **fields}
            db[TRANSIT_STATIONS].insert_one(doc)
            station_ids[code] = doc["_id"]
        else:
            station_ids[code] = existing["_id"]

    def trips() -> Any:
        for train in timetable.trains:
            yield {
                "_id": uuid.uuid4(),
                "operator": operator,
                "train_number": train.number,
                "category": train.category,
                "valid_from": _midnight(timetable.valid_from),
                "valid_until": _midnight(timetable.valid_until),
                "service_days": [d.isoformat() for d in train.service_days],
                "run_id": run_id,
                "stop_times": [
                    {
                        "station_id": station_ids[s.code],
                        "seq": s.seq,
                        "arrival_s": s.arrival_s,
                        "departure_s": s.departure_s,
                    }
                    for s in train.stops
                ],
            }

    inserted = insert_batched(db[TRANSIT_TRIPS], trips(), batch_size=500)
    removed = db[TRANSIT_TRIPS].delete_many(
        {"operator": operator, "run_id": {"$ne": run_id}}
    ).deleted_count
    stats.update(
        stations=len(names),
        stations_matched=matched,
        stations_ambiguous=ambiguous,
        stations_unmatched=len(names) - matched,
        trips=inserted,
        trips_replaced=removed,
        trail_transit=link_trails(db),
    )
    return stats


def _midnight(day: Any) -> datetime:
    return datetime(day.year, day.month, day.day, tzinfo=UTC)


def link_trails(db: Database[Document]) -> int:
    """Rebuilds `trail_transit`: matched stations within 3 km of an active trail's start or end."""
    stations = list(
        db[TRANSIT_STATIONS].find({"geom": {"$ne": None}}, {"geom": 1})
    )
    cell = 0.05  # degrees, about 5 km: wider than the search radius
    grid: dict[tuple[int, int], list[tuple[uuid.UUID, tuple[float, float]]]] = defaultdict(list)
    for s in stations:
        lon, lat = s["geom"]["coordinates"][:2]
        grid[(math.floor(lon / cell), math.floor(lat / cell))].append((s["_id"], (lon, lat)))

    docs: list[Document] = []
    trails = db[m.TRAILS].find(
        {"status": "active"}, {"start_point": 1, "end_point": 1}
    )
    for trail in trails:
        for kind in ("start", "end"):
            point = trail.get(f"{kind}_point")
            if not point:
                continue
            lon, lat = point["coordinates"][:2]
            cx, cy = math.floor(lon / cell), math.floor(lat / cell)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for station_id, coords in grid.get((cx + dx, cy + dy), ()):
                        distance = haversine_m((lon, lat), coords)
                        if distance <= MAX_STATION_DISTANCE_M:
                            docs.append(
                                {
                                    "trail_id": trail["_id"],
                                    "station_id": station_id,
                                    "end_kind": kind,
                                    "distance_m": round(distance),
                                }
                            )
    # Replace the whole collection: it is derived data, rebuilt from stations and trails.
    db[TRAIL_TRANSIT].delete_many({})
    return insert_batched(db[TRAIL_TRANSIT], docs)
