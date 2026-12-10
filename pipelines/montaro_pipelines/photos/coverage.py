"""The coverage report of `photos import --dry-run`: how many targets would get a photo."""

import uuid
from dataclasses import dataclass, field
from typing import Any

from montaro_api.core import models as m
from pymongo.database import Database

from montaro_pipelines.photos import targets
from montaro_pipelines.photos.targets import Link, Scope

Document = dict[str, Any]


@dataclass
class Coverage:
    """Photos that matched a target, counted per target. A photo counts once per target."""

    trails: dict[uuid.UUID, int] = field(default_factory=dict)
    pois: dict[uuid.UUID, tuple[str, int]] = field(default_factory=dict)
    areas: dict[uuid.UUID, int] = field(default_factory=dict)
    by_source: dict[str, int] = field(default_factory=dict)
    matched: int = 0
    unmatched: int = 0

    def add(self, provider: str, links: list[Link]) -> None:
        self.matched += 1
        self.by_source[provider] = self.by_source.get(provider, 0) + 1
        for link in links:
            if link.type == "trail":
                self.trails[link.id] = self.trails.get(link.id, 0) + 1
            elif link.type == "poi":
                category, count = self.pois.get(link.id, (link.label, 0))
                self.pois[link.id] = (category, count + 1)
            else:
                self.areas[link.id] = self.areas.get(link.id, 0) + 1


def _percent(part: int, whole: int) -> str:
    return f"{100 * part / whole:.1f}%" if whole else "-"


def render(cov: Coverage, db: Database[Document], scope: Scope) -> str:
    """The report as text (Romanian), with totals read from the database."""
    lines = ["Raport de acoperire (pozele găsite în surse, nimic descărcat)"]
    lines.append(f"Poze potrivite cu un traseu, loc sau zonă: {cov.matched}")
    lines.append(f"Poze fără nicio potrivire (ignorate): {cov.unmatched}")
    for source, count in sorted(cov.by_source.items()):
        lines.append(f"  sursa {source}: {count}")

    # A photo can also link to a trail or place just outside the area: both sides of "X din Y" count
    # only what is inside, so the share never goes over 100%.
    in_scope = {
        row["_id"]
        for row in db[m.TRAILS].find({"status": "active", **scope.filter("geom")}, {"_id": 1})
    }
    trails = {trail_id: n for trail_id, n in cov.trails.items() if trail_id in in_scope}
    lines.append("")
    lines.append(
        f"Trasee: {len(trails)} din {len(in_scope)} ar primi cel puțin o poză "
        f"({_percent(len(trails), len(in_scope))}); {sum(trails.values())} legături"
    )

    totals: dict[str, int] = {}
    poi_query: Document = {
        "status": "active",
        "category": {"$in": list(targets.POI_RADIUS_M)},
        **scope.poi_filter(),
    }
    poi_ids: set[uuid.UUID] = set()
    for row in db[m.POIS].find(poi_query, {"_id": 1, "category": 1}):
        poi_ids.add(row["_id"])
        totals[row["category"]] = totals.get(row["category"], 0) + 1
    covered: dict[str, list[int]] = {}
    for poi_id, (category, count) in cov.pois.items():
        if poi_id not in poi_ids:
            continue
        entry = covered.setdefault(category, [0, 0])
        entry[0] += 1
        entry[1] += count
    lines.append("Locuri, pe categorii (OSM):")
    for category in targets.POI_RADIUS_M:
        places, photos = covered.get(category, [0, 0])
        total = totals.get(category, 0)
        lines.append(
            f"  {category}: {places} din {total} ({_percent(places, total)}); {photos} legături"
        )

    lines.append("Zone (arii protejate și masive):")
    by_area: dict[uuid.UUID, set[uuid.UUID]] = {}
    if trails:
        for link in db[m.TRAIL_AREAS].find({"trail_id": {"$in": list(trails)}}):
            by_area.setdefault(link["area_id"], set()).add(link["trail_id"])
    for area in sorted(targets.areas(db, scope), key=lambda a: a["name"]):
        lines.append(
            f"  {area['name']} ({area['kind']}): {cov.areas.get(area['_id'], 0)} poze, "
            f"{len(by_area.get(area['_id'], ()))} trasee cu poze"
        )
    return "\n".join(lines)
