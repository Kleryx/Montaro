"""Step 20: activity, geometry (#101) and direction (#127) of every route relation.

Marking (#30) is read from the tags when the trail is loaded (step 30).
"""

from collections import defaultdict
from collections.abc import Iterable, Mapping
from typing import TYPE_CHECKING

from montaro_pipelines.osm.assemble import AssembleError, Coord, assemble
from montaro_pipelines.osm.border import extract_romania_border, starts_in_romania
from montaro_pipelines.osm.direction import (
    PLACE_CATEGORIES,
    apply_direction,
    decide_direction,
)
from montaro_pipelines.osm.load import PreparedTrail
from montaro_pipelines.osm.pois import Poi

if TYPE_CHECKING:
    from montaro_pipelines.osm.cmd_import import ImportContext

NAME = "assemble"
POST_COMMIT = False

#: Grid cell (degrees) for finding the places near a route end; larger than 1 km in Romania.
_CELL = 0.02


def activity_of(tags: Mapping[str, str]) -> str | None:
    """Montaro activity of a route relation, or None when it is not supported."""
    route = tags.get("route")
    if route in ("hiking", "foot"):
        return "hiking"
    if route in ("mtb", "bicycle", "running"):
        return route
    if route in ("ski", "piste"):
        piste = tags.get("piste:type")
        if piste == "skitour":
            return "ski_touring"
        if piste == "hike":
            return "snowshoe"
    return None


class PlaceIndex:
    """Places (POIs that can be a route end) in a grid, to match only the ones near an end."""

    def __init__(self, pois: Iterable[Poi]) -> None:
        self._cells: dict[tuple[int, int], list[Poi]] = defaultdict(list)
        for poi in pois:
            if poi.category in PLACE_CATEGORIES:
                self._cells[self._cell(poi.lon, poi.lat)].append(poi)

    @staticmethod
    def _cell(lon: float, lat: float) -> tuple[int, int]:
        return (int(lon // _CELL), int(lat // _CELL))

    def near(self, *coords: Coord) -> list[Poi]:
        found: dict[tuple[str, int], Poi] = {}
        for lon, lat in coords:
            cx, cy = self._cell(lon, lat)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for poi in self._cells.get((cx + dx, cy + dy), ()):
                        found[(poi.osm_type, poi.osm_id)] = poi
        return list(found.values())


def run(ctx: "ImportContext") -> None:
    places = PlaceIndex(ctx.data["pois"])
    # Raises `romania_border_missing` (the run is aborted) instead of importing everything.
    border = extract_romania_border(ctx.pbf_path)
    prepared: list[PreparedTrail] = []
    skipped: dict[str, int] = defaultdict(int)
    for relation in ctx.data["relations"]:
        activity = activity_of(relation.tags)
        if activity is None:
            skipped["unsupported_route_type"] += 1
            ctx.issue(
                "info",
                "unsupported_route_type",
                osm_type="r",
                osm_id=relation.id,
                details={
                    "route": relation.tags.get("route"),
                    "piste:type": relation.tags.get("piste:type"),
                },
            )
            continue
        try:
            route = assemble(relation, ctx.data["ways"])
        except AssembleError as exc:
            skipped[exc.code] += 1
            ctx.issue("warning", exc.code, osm_type="r", osm_id=relation.id)
            continue
        for warning in route.warnings:
            ctx.issue(
                "warning", warning.code, osm_type="r", osm_id=relation.id, details=warning.details
            )
        nearby = places.near(route.parts[0][0], route.parts[-1][-1])
        direction = decide_direction(route, relation.tags, nearby)
        oriented = apply_direction(route, direction)
        # Only trails whose start (as stored, after the direction is decided) is in Romania are
        # kept; the geometry of cross-border trails that start here stays whole. The ones
        # skipped here are not "seen", so step 40 retires the ones already imported.
        if not starts_in_romania(border, oriented.parts[0][0]):
            skipped["start_outside_romania"] += 1
            ctx.issue("info", "start_outside_romania", osm_type="r", osm_id=relation.id)
            continue
        prepared.append(PreparedTrail(relation, oriented, activity, direction))
    ctx.data["trails"] = prepared
    ctx.stats["trails_assembled"] = len(prepared)
    ctx.stats["relations_skipped"] = dict(skipped)
