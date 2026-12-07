"""Reading and writing GPX safely: `parse_gpx(bytes)` and `build_gpx(name, geometry, waypoints)`.

Reused by other modules (plans, recordings). The XML is first checked with `defusedxml` (no
DTD, no entities), then read with `gpxpy`.
"""

import math
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

import gpxpy
import gpxpy.gpx
from defusedxml import DefusedXmlException
from defusedxml.ElementTree import fromstring
from pyproj import CRS, Geod, Transformer
from shapely.geometry import LineString

from montaro_api.core.errors import AppError

MAX_TRACK_POINTS = 20_000
SIMPLIFY_TOLERANCE_M = 2.0
GPX_NAMESPACES = ("http://www.topografix.com/GPX/1/1", "http://www.topografix.com/GPX/1/0")
OSM_ATTRIBUTION = "© OpenStreetMap contributors"
OSM_LICENSE = "https://opendatacommons.org/licenses/odbl/"
CREATOR = "Montaro"

_GEOD = Geod(ellps="WGS84")

Coordinate = list[float]


def invalid_gpx(reason: str) -> AppError:
    return AppError("invalid_gpx", 422, "The file is not a valid GPX file.", {"reason": reason})


@dataclass
class ParsedGpx:
    tracks: list[dict[str, Any]] = field(default_factory=list)
    routes: list[dict[str, Any]] = field(default_factory=list)
    waypoints: list[dict[str, Any]] = field(default_factory=list)
    warnings: list[dict[str, Any]] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        return {
            "tracks": self.tracks,
            "routes": self.routes,
            "waypoints": self.waypoints,
            "warnings": self.warnings,
        }


def _check_xml(data: bytes) -> None:
    """Rejects DTDs, entities and anything that is not a GPX document."""
    try:
        root = fromstring(data, forbid_dtd=True, forbid_entities=True, forbid_external=True)
    except DefusedXmlException as exc:
        raise invalid_gpx("dtd_or_entities") from exc
    except Exception as exc:  # noqa: BLE001 - any parse failure means "not XML"
        raise invalid_gpx("not_xml") from exc
    tag = root.tag
    namespace, _, local = tag[1:].partition("}") if tag.startswith("{") else ("", "", tag)
    if local != "gpx" or (namespace and namespace not in GPX_NAMESPACES):
        raise invalid_gpx("not_gpx")


def length_m(coordinates: list[Coordinate]) -> int:
    if len(coordinates) < 2:
        return 0
    lons = [c[0] for c in coordinates]
    lats = [c[1] for c in coordinates]
    return round(_GEOD.line_length(lons, lats))


def _utm_for(coordinates: list[Coordinate]) -> CRS:
    lon = sum(c[0] for c in coordinates) / len(coordinates)
    lat = sum(c[1] for c in coordinates) / len(coordinates)
    zone = min(60, max(1, math.floor((lon + 180) / 6) + 1))
    return CRS.from_epsg((32600 if lat >= 0 else 32700) + zone)


def simplify(
    coordinates: list[Coordinate], tolerance_m: float = SIMPLIFY_TOLERANCE_M
) -> list[Coordinate]:
    """Douglas–Peucker in the UTM zone of the centroid; elevations of kept points are kept."""
    utm = _utm_for(coordinates)
    forward = Transformer.from_crs("EPSG:4326", utm, always_xy=True)
    back = Transformer.from_crs(utm, "EPSG:4326", always_xy=True)
    has_z = len(coordinates[0]) == 3
    xs, ys = forward.transform([c[0] for c in coordinates], [c[1] for c in coordinates])
    projected = [
        (x, y, c[2]) if has_z else (x, y) for x, y, c in zip(xs, ys, coordinates, strict=True)
    ]
    kept = LineString(projected).simplify(tolerance_m, preserve_topology=False).coords
    lons, lats = back.transform([p[0] for p in kept], [p[1] for p in kept])
    result: list[Coordinate] = []
    for lon, lat, point in zip(lons, lats, kept, strict=True):
        coordinate = [round(lon, 7), round(lat, 7)]
        if has_z:
            coordinate.append(float(point[2]))
        result.append(coordinate)
    return result


def _coordinates(points: list[Any]) -> tuple[list[Coordinate], bool]:
    """GeoJSON coordinates; elevation only when every point has one. Second value: partial."""
    with_ele = [p.elevation is not None for p in points]
    full = all(with_ele)
    coords = []
    for p in points:
        coordinate = [float(p.longitude), float(p.latitude)]
        if full:
            coordinate.append(float(p.elevation))
        coords.append(coordinate)
    return coords, any(with_ele) and not full


def _line(name: str | None, points: list[Any], result: ParsedGpx) -> dict[str, Any] | None:
    if len(points) < 2:
        if points:
            result.warnings.append(
                {"code": "line_too_short", "details": {"name": name, "points": 1}}
            )
        return None
    coords, partial = _coordinates(points)
    if partial:
        result.warnings.append({"code": "elevation_incomplete", "details": {"name": name}})
    if len(coords) > MAX_TRACK_POINTS:
        simplified = simplify(coords)
        result.warnings.append(
            {
                "code": "track_simplified",
                "details": {"from_points": len(coords), "to_points": len(simplified)},
            }
        )
        coords = simplified
    return {
        "name": name,
        "geometry": {"type": "LineString", "coordinates": coords},
        "points": len(coords),
        "length_m": length_m(coords),
    }


def parse_gpx(data: bytes) -> ParsedGpx:
    """Tracks (one per segment), routes and waypoints of a GPX 1.0/1.1 file.

    Raises `422 invalid_gpx` for anything that is not safe, well-formed GPX and `422 empty_gpx`
    when the file has no point at all.
    """
    _check_xml(data)
    try:
        gpx = gpxpy.parse(data.decode("utf-8-sig"))
    except (UnicodeDecodeError, gpxpy.gpx.GPXException, ValueError) as exc:
        raise invalid_gpx("not_gpx") from exc

    result = ParsedGpx()
    for track in gpx.tracks:
        segments = [s for s in track.segments if s.points]
        for index, segment in enumerate(segments, start=1):
            name = track.name
            if index > 1:
                name = f"{track.name or ''} ({index})".strip()
            line = _line(name, segment.points, result)
            if line:
                result.tracks.append(line)
    for route in gpx.routes:
        line = _line(route.name, route.points, result)
        if line:
            result.routes.append(line)
    for point in gpx.waypoints:
        result.waypoints.append(
            {
                "name": point.name,
                "lon": float(point.longitude),
                "lat": float(point.latitude),
                "ele_m": float(point.elevation) if point.elevation is not None else None,
            }
        )
    if not (result.tracks or result.routes or result.waypoints):
        raise AppError("empty_gpx", 422, "The GPX file has no points.")
    return result


def build_gpx(name: str, geometry: dict[str, Any], waypoints: list[dict[str, Any]]) -> str:
    """A GPX 1.1 document: one track (one segment per line) plus waypoints, with OSM credit."""
    gpx = gpxpy.gpx.GPX()
    gpx.creator = CREATOR
    gpx.name = name
    gpx.description = OSM_ATTRIBUTION
    gpx.author_name = CREATOR
    gpx.copyright_author = "OpenStreetMap contributors"
    gpx.copyright_license = OSM_LICENSE
    gpx.copyright_year = str(datetime.now(UTC).year)
    gpx.time = datetime.now(UTC).replace(microsecond=0)

    track = gpxpy.gpx.GPXTrack(name=name)
    gpx.tracks.append(track)
    lines = (
        [geometry["coordinates"]]
        if geometry["type"] == "LineString"
        else list(geometry["coordinates"])
    )
    for line in lines:
        segment = gpxpy.gpx.GPXTrackSegment()
        for coordinate in line:
            segment.points.append(
                gpxpy.gpx.GPXTrackPoint(
                    latitude=coordinate[1],
                    longitude=coordinate[0],
                    elevation=coordinate[2] if len(coordinate) > 2 else None,
                )
            )
        track.segments.append(segment)
    for waypoint in waypoints:
        gpx.waypoints.append(
            gpxpy.gpx.GPXWaypoint(
                latitude=waypoint["lat"], longitude=waypoint["lon"], name=waypoint.get("name")
            )
        )
    xml: str = gpx.to_xml(version="1.1")
    return xml
