"""Send a trail or a saved plan to Garmin Connect as a course (issue #246).

The user's explicit action only. The course carries the track points and their elevations; the
OpenStreetMap credit goes in the description. Written from the publicly described Courses API;
the points to verify against the official documentation are listed in the pull request.
"""

import uuid
from typing import Any

from pydantic import BaseModel, Field, model_validator
from pyproj import Geod

from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.integrations import service as integrations
from montaro_api.modules.integrations.base import ProviderUnauthorized
from montaro_api.modules.integrations.registry import get_provider
from montaro_api.modules.integrations.schema import INTEGRATION_CONNECTIONS
from montaro_api.modules.integrations_garmin.provider import PROVIDER
from montaro_api.modules.plans.schema import PLANS
from montaro_api.modules.trail_gpx.service import lines_of, track_points
from montaro_api.modules.trail_profile.service import load_profile_data
from montaro_api.modules.trails.service import get_active_trail_by_slug

#: Montaro activity -> the course type of Garmin. Others have no Garmin equivalent.
ACTIVITY_TYPES = {
    "hiking": "HIKING",
    "running": "TRAIL_RUNNING",
    "mtb": "MOUNTAIN_BIKING",
    "bicycle": "ROAD_BIKING",
}
#: A course longer than this is thinned (the first and last points always stay).
MAX_POINTS = 4000
ATTRIBUTION = "© OpenStreetMap contributors (ODbL). Sent from Montaro."


class CourseIn(BaseModel):
    trail_slug: str | None = Field(default=None, min_length=1, max_length=200)
    plan_id: uuid.UUID | None = None
    name: str = Field(min_length=1, max_length=100)

    @model_validator(mode="after")
    def _one_source(self) -> "CourseIn":
        if (self.trail_slug is None) == (self.plan_id is None):
            raise ValueError("send exactly one of trail_slug and plan_id")
        return self


class CourseOut(BaseModel):
    provider: str = "garmin"
    course_id: str | None


Point = tuple[float, float, float | None]


def thin(points: list[Point], limit: int = MAX_POINTS) -> list[Point]:
    """At most `limit` points, evenly spaced by index, keeping the first and the last."""
    if len(points) <= limit:
        return points
    step = (len(points) - 1) / (limit - 1)
    picked = [points[round(i * step)] for i in range(limit)]
    picked[-1] = points[-1]
    return picked


def _stats(points: list[Point]) -> tuple[float, float]:
    gain = loss = 0.0
    previous: float | None = None
    for _, _, ele in points:
        if ele is None:
            continue
        if previous is not None:
            delta = ele - previous
            gain += max(delta, 0.0)
            loss += max(-delta, 0.0)
        previous = ele
    return gain, loss


def course_payload(
    name: str, activity_type: str, points: list[Point], length_m: float
) -> dict[str, Any]:
    points = thin(points)
    gain, loss = _stats(points)
    geo_points = []
    for lon, lat, ele in points:
        point: dict[str, Any] = {"latitude": lat, "longitude": lon}
        if ele is not None:
            point["elevation"] = ele
        geo_points.append(point)
    return {
        "courseName": name,
        "description": ATTRIBUTION,
        "activityType": activity_type,
        "coordinateSystem": "WGS_84",
        "distance": round(length_m),
        "elevationGain": round(gain),
        "elevationLoss": round(loss),
        "geoPoints": geo_points,
    }


def _length_m(points: list[Point]) -> float:
    geod = Geod(ellps="WGS84")
    total = 0.0
    for a, b in zip(points, points[1:], strict=False):
        total += geod.inv(a[0], a[1], b[0], b[1])[2]
    return total


def _unsupported() -> AppError:
    return AppError(
        "unsupported_activity", 422, "Garmin has no course type for this activity."
    )


async def _trail_points(db: Database, slug: str) -> tuple[str, list[Point]]:
    trail = await get_active_trail_by_slug(db, slug)
    activity = ACTIVITY_TYPES.get(trail["activity"])
    if activity is None:
        raise _unsupported()
    try:
        data = await load_profile_data(db, trail)
    except AppError as exc:
        if exc.code != "profile_not_ready":
            raise
        data = None  # no elevations yet: the course is sent without them
    parts = track_points(lines_of(trail["geom"]), data)
    return activity, [point for part in parts for point in part]


async def _plan_points(db: Database, user_id: uuid.UUID, plan_id: uuid.UUID) -> tuple[str, list[Point]]:
    plan: Document | None = await db[PLANS].find_one({"_id": plan_id, "user_id": user_id})
    if plan is None:
        raise AppError("not_found", 404, "Plan not found.")
    activity = ACTIVITY_TYPES.get(plan["profile"])
    if activity is None:
        raise _unsupported()
    points: list[Point] = [
        (c[0], c[1], c[2] if len(c) > 2 else None) for c in plan["geometry"]["coordinates"]
    ]
    return activity, points


async def send_course(db: Database, user_id: uuid.UUID, payload: CourseIn) -> CourseOut:
    provider = get_provider("garmin")  # 503 provider_not_configured
    doc = await db[INTEGRATION_CONNECTIONS].find_one({"user_id": user_id, "provider": "garmin"})
    if doc is None or doc["status"] == "revoked":
        raise AppError("not_connected", 409, "Garmin is not connected.")
    if payload.trail_slug is not None:
        activity, points = await _trail_points(db, payload.trail_slug)
    else:
        assert payload.plan_id is not None
        activity, points = await _plan_points(db, user_id, payload.plan_id)
    if len(points) < 2:
        raise AppError("invalid_course", 422, "The route has too few points.")
    body = course_payload(payload.name, activity, points, _length_m(points))
    conn = await integrations.fresh_connection(db, provider, doc)
    try:
        course_id = await integrations._guard(  # noqa: SLF001 - the shared provider-failure mapping
            provider, PROVIDER.create_course(conn, body)
        )
    except ProviderUnauthorized:
        await integrations.mark_reconnect_required(db, conn.id)
        raise integrations.reconnect_required() from None
    return CourseOut(course_id=course_id)


__all__ = ["CourseIn", "CourseOut", "course_payload", "send_course", "thin"]
