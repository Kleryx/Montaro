"""Reading GPX, FIT and TCX files into the raw points of an activity. Pure functions, no database.

The result is what `processing.process` needs: `(lon, lat, ele_or_None, t_unix_ms, None)`. Only
the track is read: heart rate and any other health data in the files are ignored on purpose.
"""

import io
import math
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import PurePath
from typing import Any, Literal

import fitdecode
import gpxpy
import gpxpy.gpx
from defusedxml import DefusedXmlException
from defusedxml.ElementTree import fromstring

from montaro_api.core.errors import AppError
from montaro_api.modules.activities.processing import RawPoint
from montaro_api.modules.activities.schemas import MAX_POINTS, ActivityType
from montaro_api.modules.gpx.service import parse_gpx

MAX_IMPORT_BYTES = 25 * 1024 * 1024
MAX_NAME_LENGTH = 120

ImportSource = Literal["gpx", "fit", "tcx"]

_SEMICIRCLES_TO_DEGREES = 180.0 / 2**31
_FIT_MAGIC = b".FIT"
_TCX_NAMESPACE = "http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"

# FIT `sport` values (the names of the FIT profile) -> activity type.
_FIT_SPORTS: dict[str, ActivityType] = {
    "hiking": "hiking",
    "running": "running",
    "trail_running": "running",
    "cycling": "bicycle",
    "alpine_skiing": "ski_touring",
    "backcountry": "ski_touring",
    "snowshoeing": "snowshoe",
}
_TCX_SPORTS: dict[str, ActivityType] = {"running": "running", "biking": "bicycle"}


@dataclass
class ImportedTrack:
    source: ImportSource
    type: ActivityType
    name: str | None
    points: list[RawPoint]


def invalid_file(reason: str) -> AppError:
    return AppError(
        "invalid_file", 422, "The file is not a valid GPX, FIT or TCX file.", {"reason": reason}
    )


def missing_timestamps() -> AppError:
    return AppError(
        "missing_timestamps", 422, "The track has no timestamps, so it cannot be imported."
    )


def too_large() -> AppError:
    return AppError(
        "payload_too_large",
        413,
        "The file is too large.",
        {"max_bytes": MAX_IMPORT_BYTES},
    )


def fit_activity_type(sport: Any, sub_sport: Any = None) -> ActivityType:
    """`cycling` + `mountain` is `mtb`, `cycling` is `bicycle`; anything unknown is `other`."""
    sport_name = str(sport).lower() if sport is not None else ""
    sub_name = str(sub_sport).lower() if sub_sport is not None else ""
    if sport_name == "cycling" and sub_name == "mountain":
        return "mtb"
    return _FIT_SPORTS.get(sport_name, "other")


def _ms(moment: datetime | None) -> int | None:
    if moment is None:
        return None
    moment = moment.replace(tzinfo=UTC) if moment.tzinfo is None else moment.astimezone(UTC)
    millis = int(moment.timestamp() * 1000)
    return millis if millis >= 0 else None


def _point(lon: Any, lat: Any, ele: Any, moment: datetime | None) -> RawPoint | None:
    """A valid point, or `None` when the position or the time is missing or out of range."""
    stamp = _ms(moment)
    if stamp is None or lon is None or lat is None:
        return None
    lon, lat = float(lon), float(lat)
    if not (math.isfinite(lon) and math.isfinite(lat)) or abs(lon) > 180 or abs(lat) > 90:
        return None
    elevation: float | None = None
    if ele is not None:
        value = float(ele)
        if math.isfinite(value) and -1000 <= value <= 10000:
            elevation = value
    return (lon, lat, elevation, stamp, None)


def _thin(points: list[RawPoint]) -> list[RawPoint]:
    """Even decimation of tracks above the limit of an activity, keeping the first and last."""
    if len(points) <= MAX_POINTS:
        return points
    step = (len(points) - 1) / (MAX_POINTS - 1)
    return [points[round(i * step)] for i in range(MAX_POINTS)]


def _finish(
    source: ImportSource, kind: ActivityType, name: str | None, points: list[RawPoint | None]
) -> ImportedTrack:
    valid = sorted((p for p in points if p is not None), key=lambda p: p[3])
    if not valid:
        # Positions without times (or no positions at all): the reason is the missing times.
        raise missing_timestamps() if points else invalid_file("no_points")
    return ImportedTrack(source, kind, name, _thin(valid))


# --- GPX ---------------------------------------------------------------------------------------


def parse_gpx_file(data: bytes) -> ImportedTrack:
    try:
        parse_gpx(data)  # safe XML (no DTD or entities) and a well-formed GPX with points
        gpx = gpxpy.parse(data.decode("utf-8-sig"))
    except AppError as exc:
        raise invalid_file(exc.code) from exc
    except (UnicodeDecodeError, gpxpy.gpx.GPXException, ValueError) as exc:
        raise invalid_file("not_gpx") from exc
    track = next((t for t in gpx.tracks if any(s.points for s in t.segments)), None)
    if track is None:
        raise invalid_file("no_track")
    points = [
        _point(p.longitude, p.latitude, p.elevation, p.time)
        for segment in track.segments
        for p in segment.points
    ]
    name = track.name or gpx.name
    return _finish("gpx", "hiking", name, points)


# --- TCX ---------------------------------------------------------------------------------------


def _local(tag: str) -> str:
    return tag.rpartition("}")[2]


def _text(element: Any, name: str) -> str | None:
    for child in element:
        if _local(child.tag) == name and child.text:
            return str(child.text).strip()
    return None


def _time(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def parse_tcx_file(data: bytes) -> ImportedTrack:
    try:
        root = fromstring(data, forbid_dtd=True, forbid_entities=True, forbid_external=True)
    except DefusedXmlException as exc:
        raise invalid_file("dtd_or_entities") from exc
    except Exception as exc:  # noqa: BLE001 - any parse failure means "not XML"
        raise invalid_file("not_xml") from exc
    if _local(root.tag) != "TrainingCenterDatabase":
        raise invalid_file("not_tcx")
    activity = next((e for e in root.iter() if _local(e.tag) == "Activity"), None)
    if activity is None:
        raise invalid_file("no_activity")
    kind = _TCX_SPORTS.get(str(activity.get("Sport", "")).lower(), "hiking")
    points: list[RawPoint | None] = []
    for trackpoint in (e for e in activity.iter() if _local(e.tag) == "Trackpoint"):
        position = next((c for c in trackpoint if _local(c.tag) == "Position"), None)
        if position is None:
            continue  # a trackpoint without position (e.g. a paused sensor) is not a point
        try:
            lat = float(_text(position, "LatitudeDegrees") or "nan")
            lon = float(_text(position, "LongitudeDegrees") or "nan")
            altitude = _text(trackpoint, "AltitudeMeters")
            ele = float(altitude) if altitude else None
        except ValueError:
            continue
        points.append(_point(lon, lat, ele, _time(_text(trackpoint, "Time"))))
    return _finish("tcx", kind, None, points)


# --- FIT ---------------------------------------------------------------------------------------


def parse_fit_file(data: bytes) -> ImportedTrack:
    sport: Any = None
    sub_sport: Any = None
    points: list[RawPoint | None] = []
    try:
        with fitdecode.FitReader(io.BytesIO(data)) as reader:
            for frame in reader:
                if not isinstance(frame, fitdecode.FitDataMessage):
                    continue
                if frame.name == "sport":
                    sport = frame.get_value("sport", fallback=sport)
                    sub_sport = frame.get_value("sub_sport", fallback=sub_sport)
                elif frame.name == "record":
                    lat = frame.get_value("position_lat", fallback=None)
                    lon = frame.get_value("position_long", fallback=None)
                    if lat is None or lon is None:
                        continue
                    ele = frame.get_value("enhanced_altitude", fallback=None)
                    if ele is None:
                        ele = frame.get_value("altitude", fallback=None)
                    moment = frame.get_value("timestamp", fallback=None)
                    points.append(
                        _point(
                            lon * _SEMICIRCLES_TO_DEGREES,
                            lat * _SEMICIRCLES_TO_DEGREES,
                            ele,
                            moment if isinstance(moment, datetime) else None,
                        )
                    )
    except fitdecode.FitError as exc:
        raise invalid_file("not_fit") from exc
    except (ValueError, TypeError, EOFError, OverflowError) as exc:
        raise invalid_file("not_fit") from exc
    return _finish("fit", fit_activity_type(sport, sub_sport), None, points)


# --- entry point -------------------------------------------------------------------------------


def detect_format(filename: str | None, data: bytes) -> ImportSource:
    """The content decides; the extension only breaks the tie between the two XML formats."""
    if data[8:12] == _FIT_MAGIC:
        return "fit"
    head = data[:4096].decode("utf-8-sig", errors="ignore")
    if "<gpx" in head:
        return "gpx"
    if "TrainingCenterDatabase" in head:
        return "tcx"
    extension = PurePath(filename or "").suffix.lower().lstrip(".")
    if extension in ("gpx", "tcx") and head.lstrip().startswith("<"):
        return extension  # type: ignore[return-value]
    raise invalid_file("unknown_format")


def parse_file(filename: str | None, data: bytes) -> ImportedTrack:
    if len(data) > MAX_IMPORT_BYTES:
        raise too_large()
    source = detect_format(filename, data)
    track = {"gpx": parse_gpx_file, "tcx": parse_tcx_file, "fit": parse_fit_file}[source](data)
    track.name = _name(track.name, filename)
    return track


def _name(embedded: str | None, filename: str | None) -> str | None:
    """The name inside the file, else the file name without extension; `None` for neither."""
    for candidate in (embedded, PurePath(filename or "").stem):
        if candidate and candidate.strip():
            return candidate.strip()[:MAX_NAME_LENGTH].strip()
    return None
