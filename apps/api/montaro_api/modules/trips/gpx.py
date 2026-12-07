"""GPX 1.1 of a trip: one `<trk>` per day, named "Ziua N – <name>" ("Day N – <name>" in
English), and one `<wpt>` per overnight place."""

import uuid
from datetime import UTC, datetime
from typing import Any

import gpxpy.gpx

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.gpx.service import CREATOR, OSM_ATTRIBUTION, OSM_LICENSE
from montaro_api.modules.plans.schema import PLANS
from montaro_api.modules.trail_gpx.service import DEM_ATTRIBUTION, lines_of, track_points
from montaro_api.modules.trail_profile.service import load_profile_data
from montaro_api.modules.trails.service import display_name
from montaro_api.modules.trips.service import item_not_found

DAY_LABEL = {"ro": "Ziua", "en": "Day"}
Point = tuple[float, float, float | None]


def _plan_lines(plan: Document) -> list[list[Point]]:
    return [[(c[0], c[1], c[2] if len(c) == 3 else None) for c in plan["geometry"]["coordinates"]]]


async def build_trip_gpx(db: Database, user_id: uuid.UUID, trip: Document, locale: str) -> str:
    """Raises `422 trip_item_not_found` when a day's plan or trail no longer exists: a GPX
    without that day would pass for the whole trip."""
    days = sorted(trip["days"], key=lambda d: d["day_number"])
    plans = {
        p["_id"]: p
        async for p in db[PLANS].find(
            {"_id": {"$in": [d["plan_id"] for d in days if d["plan_id"]]}, "user_id": user_id}
        )
    }
    trails = {
        t["_id"]: t
        async for t in db[m.TRAILS].find(
            {"_id": {"$in": [d["trail_id"] for d in days if d["trail_id"]]}}
        )
        if t.get("status") != "hidden"
    }
    poi_ids = [d["overnight_poi_id"] for d in days if d["overnight_poi_id"]]
    pois = {
        p["_id"]: p async for p in db[m.POIS].find({"_id": {"$in": poi_ids}, "status": "active"})
    }

    gpx = gpxpy.gpx.GPX()
    gpx.creator = CREATOR
    gpx.name = trip["name"]
    gpx.author_name = CREATOR
    gpx.copyright_author = "OpenStreetMap contributors"
    gpx.copyright_license = OSM_LICENSE
    gpx.copyright_year = str(datetime.now(UTC).year)
    gpx.time = datetime.now(UTC).replace(microsecond=0)
    description = OSM_ATTRIBUTION
    label = DAY_LABEL.get(locale, DAY_LABEL["ro"])

    for day in days:
        number = day["day_number"]
        if day["plan_id"]:
            plan = plans.get(day["plan_id"])
            if plan is None:
                raise item_not_found(number, "plan_id")
            name = plan["name"]
            lines = _plan_lines(plan)
        else:
            trail = trails.get(day["trail_id"])
            if trail is None:
                raise item_not_found(number, "trail_id")
            name = display_name(trail, locale)
            try:
                data = await load_profile_data(db, trail)
            except AppError as exc:
                if exc.code != "profile_not_ready":
                    raise
                data = None  # no elevations yet: the track is still valid, just without <ele>
            lines = track_points(lines_of(trail["geom"]), data)
            if data is not None and DEM_ATTRIBUTION not in description:
                description += f"; {DEM_ATTRIBUTION}"
        track = gpxpy.gpx.GPXTrack(name=f"{label} {number} – {name}")
        gpx.tracks.append(track)
        for points in lines:
            segment = gpxpy.gpx.GPXTrackSegment()
            for lon, lat, elevation in points:
                segment.points.append(
                    gpxpy.gpx.GPXTrackPoint(latitude=lat, longitude=lon, elevation=elevation)
                )
            track.segments.append(segment)
        poi_id = day["overnight_poi_id"]
        if poi_id:
            poi = pois.get(poi_id)
            if poi is None:
                raise item_not_found(number, "overnight_poi_id")
            lon, lat = poi["geom"]["coordinates"][:2]
            gpx.waypoints.append(
                gpxpy.gpx.GPXWaypoint(
                    latitude=lat,
                    longitude=lon,
                    elevation=poi.get("ele_m"),
                    name=poi.get("name"),
                    type=poi["category"],
                )
            )
    gpx.description = description
    gpx.link = f"{get_settings().web_url.rstrip('/')}/trips/{trip['_id']}"
    xml: str = gpx.to_xml(version="1.1")
    return xml


def attachment_name(trip: dict[str, Any]) -> str:
    return f"tura-{trip['_id']}.gpx"
