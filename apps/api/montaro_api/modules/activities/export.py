"""Personal data export: the user's activities as JSON, each with a GPX of its raw points.

The privacy zones are not applied: this is the user's own data. The GPX holds the points as
recorded (longitude, latitude, elevation and time), accuracy filtering is not applied.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

import gpxpy.gpx

from montaro_api.core.db import Database, Document
from montaro_api.modules.activities import processing
from montaro_api.modules.activities.schema import ACTIVITIES, ACTIVITY_TRACKS
from montaro_api.modules.gpx.service import CREATOR


def _iso(value: datetime) -> str:
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _id(value: Any) -> str | None:
    return None if value is None else str(value)


def build_gpx(name: str, points: list[processing.RawPoint]) -> str:
    gpx = gpxpy.gpx.GPX()
    gpx.creator = CREATOR
    track = gpxpy.gpx.GPXTrack(name=name)
    segment = gpxpy.gpx.GPXTrackSegment()
    for lon, lat, ele, t_ms, _accuracy in points:
        segment.points.append(
            gpxpy.gpx.GPXTrackPoint(
                latitude=lat,
                longitude=lon,
                elevation=ele,
                time=datetime.fromtimestamp(t_ms / 1000, UTC),
            )
        )
    track.segments.append(segment)
    gpx.tracks.append(track)
    xml: str = gpx.to_xml(version="1.1")
    return xml


async def _gpx_of(db: Database, row: Document) -> str | None:
    track = await db[ACTIVITY_TRACKS].find_one({"activity_id": row["_id"]})
    if track is None:
        return None
    return build_gpx(row["name"], processing.unpack_points(track["points"]))


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    cursor = db[ACTIVITIES].find({"user_id": user_id}).sort([("started_at", 1), ("_id", 1)])
    activities = []
    async for row in cursor:
        activities.append(
            {
                "id": str(row["_id"]),
                "client_id": str(row["client_id"]),
                "type": row["type"],
                "name": row["name"],
                "started_at": _iso(row["started_at"]),
                "finished_at": _iso(row["finished_at"]),
                "distance_m": row["distance_m"],
                "moving_time_s": row["moving_time_s"],
                "elapsed_time_s": row["elapsed_time_s"],
                "ascent_m": row.get("ascent_m"),
                "descent_m": row.get("descent_m"),
                "min_ele_m": row.get("min_ele_m"),
                "max_ele_m": row.get("max_ele_m"),
                "visibility": row["visibility"],
                "source": row["source"],
                "notes": row.get("notes"),
                "trail_id": _id(row.get("trail_id")),
                "plan_id": _id(row.get("plan_id")),
                "geometry": row["geometry"],
                "profile": {
                    "distances_m": row["profile"]["distances_m"],
                    "elevations_m": row["profile"]["elevations_m"],
                },
                "splits": row["splits"],
                "elevation_source": row["elevation_source"],
                "created_at": _iso(row["created_at"]),
                "updated_at": _iso(row["updated_at"]),
                "gpx": await _gpx_of(db, row),
            }
        )
    return {"activities": activities}
