"""Export of the OSM data problems of one import as MapRoulette tasks (issue #228).

Line-delimited GeoJSON, one `Feature` (a `Point`) per line. Nothing is published or edited here:
a person uploads the file to MapRoulette with their own account. © OpenStreetMap contributors.

- `gap`: the middle of the gap between two parts of a route. Gaps are not stored as import issues;
  they are read from the trails the run loaded (`gap_count > 0`; the parts of `geom` are the
  route parts, so the gap is between the end of a part and the start of the next).
- `missing_members`: the `missing_way` issues of the run (a relation member absent from the
  extract). The issue has no position, so the point is an end of the route, not the exact spot.

Other issues (`dem_missing`, ...) are not about OSM data and are never exported.
"""

import json
import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any

import montaro_api.core.models as m
from pymongo.database import Database
from pyproj import Geod

Document = dict[str, Any]

OSM_URL = "https://www.openstreetmap.org"
ATTRIBUTION = "© OpenStreetMap contributors"
#: Issue codes exported as `missing_members` tasks.
MISSING_CODES = ("missing_way", "missing_members")
_GEOD = Geod(ellps="WGS84")


class RunNotFoundError(LookupError):
    """There is no import run with the given id."""


@dataclass(frozen=True, slots=True)
class Task:
    kind: str
    lon: float
    lat: float
    properties: Document

    def feature(self) -> Document:
        return {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [self.lon, self.lat]},
            "properties": self.properties,
        }

    def line(self) -> str:
        return json.dumps(self.feature(), ensure_ascii=False, separators=(",", ":"))


def midpoint(a: list[float], b: list[float]) -> tuple[float, float, int]:
    """The point halfway between two ends (geodesic) and their distance in metres."""
    az, _, dist = _GEOD.inv(a[0], a[1], b[0], b[1])
    lon, lat, _ = _GEOD.fwd(a[0], a[1], az, dist / 2)
    return round(lon, 7), round(lat, 7), round(dist)


def _label(trail: Document) -> str:
    return str(trail.get("name") or trail.get("ref") or f"relation {trail['osm_id']}")


def _base(trail: Document, kind: str) -> Document:
    return {
        "kind": kind,
        "relation_id": trail["osm_id"],
        "trail_name": trail.get("name"),
        "osm_url": f"{OSM_URL}/relation/{trail['osm_id']}",
        "attribution": ATTRIBUTION,
    }


def gap_tasks(trail: Document) -> list[Task]:
    parts = (trail.get("geom") or {}).get("coordinates") or []
    tasks: list[Task] = []
    for before, after in zip(parts, parts[1:], strict=False):
        lon, lat, gap_m = midpoint(before[-1], after[0])
        name = _label(trail)
        tasks.append(
            Task(
                "gap",
                lon,
                lat,
                {
                    **_base(trail, "gap"),
                    "gap_m": gap_m,
                    "instruction": (
                        f"The trail relation “{name}” has a {gap_m} m gap here. "
                        "Check whether paths are missing from the relation or whether the "
                        "trail really has a break."
                    ),
                },
            )
        )
    return tasks


def missing_task(trail: Document, issue: Document) -> Task | None:
    details = issue.get("details") or {}
    point = details.get("point")
    if point is None:
        start = (trail.get("start_point") or {}).get("coordinates")
        point = start
    if not point:
        return None
    way_id = details.get("way_id")
    name = _label(trail)
    way = f" (way {way_id})" if way_id else ""
    return Task(
        "missing_members",
        float(point[0]),
        float(point[1]),
        {
            **_base(trail, "missing_members"),
            "gap_m": None,
            "instruction": (
                f"The trail relation “{name}” has a member{way} that is missing from "
                "the OSM extract. The point is an end of the route, not the exact location: "
                "check the relation members."
            ),
        },
    )


def collect_tasks(db: Database[Document], run_id: uuid.UUID) -> Iterator[Task]:
    """The tasks of one run, gaps first (by OSM id), then missing members."""
    if db[m.IMPORT_RUNS].find_one({"_id": run_id}, {"_id": 1}) is None:
        raise RunNotFoundError(f"nu există rularea {run_id}")
    trails = db[m.TRAILS].find(
        {"last_import_run_id": run_id, "osm_type": "r", "gap_count": {"$gt": 0}}
    )
    for trail in trails.sort("osm_id", 1):
        yield from gap_tasks(trail)
    issues = db[m.IMPORT_ISSUES].find(
        {"run_id": run_id, "code": {"$in": list(MISSING_CODES)}, "osm_type": "r"}
    )
    for issue in issues.sort("osm_id", 1):
        trail = db[m.TRAILS].find_one({"osm_type": "r", "osm_id": issue["osm_id"]})
        task = missing_task(trail, issue) if trail is not None else None
        if task is not None:
            yield task
