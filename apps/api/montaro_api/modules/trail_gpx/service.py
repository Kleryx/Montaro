"""GPX 1.1 of a trail: one `<trkseg>` per continuous part (gaps are never joined), `<ele>` from
the stored profile when there is one, one `<wpt>` per POI of the trail."""

import re
from typing import Any

import gpxpy.gpx
from pyproj import Geod

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.modules.gpx.service import CREATOR, OSM_ATTRIBUTION, OSM_LICENSE
from montaro_api.modules.trail_profile.service import ProfileData, interpolate, reverse
from montaro_api.modules.trails.service import display_name

DEM_ATTRIBUTION = (
    "Copernicus DEM GLO-30: © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 "
    "provided under COPERNICUS by the European Union and ESA; all rights reserved"
)
_GEOD = Geod(ellps="WGS84")

Line = list[list[float]]


def lines_of(geometry: Document) -> list[Line]:
    if geometry["type"] == "LineString":
        return [geometry["coordinates"]]
    return [line for line in geometry["coordinates"] if len(line) >= 2]


def oriented(lines: list[Line], direction: str) -> list[Line]:
    if direction != "reverse":
        return lines
    return [list(reversed(line)) for line in reversed(lines)]


def cumulative_m(line: Line) -> list[float]:
    """Geodesic distance from the first vertex to each vertex."""
    out = [0.0]
    for a, b in zip(line, line[1:], strict=False):
        out.append(out[-1] + _GEOD.inv(a[0], a[1], b[0], b[1])[2])
    return out


def part_ranges(data: ProfileData, lines: list[Line]) -> list[tuple[float, float]]:
    """Where each line sits on the profile's distance axis: from the profile's `parts` when they
    match the lines one to one, otherwise by laying the lines end to end."""
    if len(data.parts) == len(lines):
        return [(data.distances_m[s], data.distances_m[e]) for s, e in data.parts]
    ranges = []
    start = 0.0
    for line in lines:
        length = cumulative_m(line)[-1]
        ranges.append((start, start + length))
        start += length
    return ranges


def track_points(
    lines: list[Line], data: ProfileData | None
) -> list[list[tuple[float, float, float | None]]]:
    """(lon, lat, elevation) for each vertex of each part."""
    ranges = part_ranges(data, lines) if data else []
    result = []
    for index, line in enumerate(lines):
        distances = cumulative_m(line) if data else []
        points = []
        for i, coordinate in enumerate(line):
            elevation: float | None = None
            if data:
                low, high = ranges[index]
                at = min(max(low + distances[i], low), high)
                value = interpolate(data, at)
                elevation = None if value is None else round(value, 1)
            points.append((coordinate[0], coordinate[1], elevation))
        result.append(points)
    return result


async def trail_waypoints(db: Database, trail: Document) -> list[dict[str, Any]]:
    links = {
        link["poi_id"]: link
        for link in await db[m.TRAIL_POIS].find({"trail_id": trail["_id"]}).to_list(None)
    }
    if not links:
        return []
    pois = await db[m.POIS].find({"_id": {"$in": list(links)}, "status": "active"}).to_list(None)
    ordered = sorted(pois, key=lambda p: (links[p["_id"]]["distance_along_m"], str(p["_id"])))
    return [
        {
            "name": poi.get("name"),
            "category": poi["category"],
            "lon": poi["geom"]["coordinates"][0],
            "lat": poi["geom"]["coordinates"][1],
            "ele_m": poi.get("ele_m"),
            "along": links[poi["_id"]]["distance_along_m"],
        }
        for poi in ordered
    ]


def build_trail_gpx(
    trail: Document,
    direction: str,
    data: ProfileData | None,
    waypoints: list[dict[str, Any]],
    locale: str = "ro",
) -> str:
    if data is not None and direction == "reverse":
        data = reverse(data)
    lines = oriented(lines_of(trail["geom"]), direction)
    name = display_name(trail, locale)

    gpx = gpxpy.gpx.GPX()
    gpx.creator = CREATOR
    gpx.name = name
    gpx.description = OSM_ATTRIBUTION + (f"; {DEM_ATTRIBUTION}" if data else "")
    gpx.author_name = CREATOR
    gpx.link = f"{get_settings().web_url.rstrip('/')}/trails/{trail['slug']}"
    gpx.link_text = name
    gpx.copyright_author = "OpenStreetMap contributors"
    gpx.copyright_license = OSM_LICENSE

    track = gpxpy.gpx.GPXTrack(name=name)
    gpx.tracks.append(track)
    for points in track_points(lines, data):
        segment = gpxpy.gpx.GPXTrackSegment()
        for lon, lat, elevation in points:
            segment.points.append(
                gpxpy.gpx.GPXTrackPoint(latitude=lat, longitude=lon, elevation=elevation)
            )
        track.segments.append(segment)

    for waypoint in sorted(waypoints, key=lambda w: w["along"], reverse=direction == "reverse"):
        gpx.waypoints.append(
            gpxpy.gpx.GPXWaypoint(
                latitude=waypoint["lat"],
                longitude=waypoint["lon"],
                elevation=waypoint["ele_m"],
                name=waypoint["name"],
                type=waypoint["category"],
            )
        )
    xml: str = gpx.to_xml(version="1.1")
    return xml


def attachment_name(slug: str) -> str:
    return f"{re.sub(r'[^A-Za-z0-9._-]', '-', slug) or 'traseu'}.gpx"
