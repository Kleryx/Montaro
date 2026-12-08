"""Create, read, update, delete and list the multi-day trips of a user.

A trip is private to its owner. Each day points to one of the owner's plans or to one trail; the
statistics of the day are the plan's or the trail's own figures, copied as they are (a figure
the source does not have stays `null`, never 0). The totals are sums and are `null` as soon as
one day has an unknown value. Plans, trails and POIs are read when the trip is read, so a day
whose target was deleted meanwhile reads as unknown (`plan: null`, `trail: null`).
"""

import uuid
from datetime import date, datetime
from typing import Any

from pyproj import Geod

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Cursor, PageParams, encode_cursor
from montaro_api.modules.plans.schema import PLANS
from montaro_api.modules.plans.service import to_summary as plan_summary
from montaro_api.modules.trail_gpx.service import lines_of, track_points
from montaro_api.modules.trail_profile.service import load_profile_data
from montaro_api.modules.trails.schemas import TrailSummary
from montaro_api.modules.trails.service import summaries as trail_summaries
from montaro_api.modules.trips.schema import TRIPS
from montaro_api.modules.trips.schemas import (
    Day,
    DayIn,
    OvernightPoi,
    OvernightSuggestion,
    OvernightSuggestions,
    SplitDay,
    SplitProposal,
    SplitRequest,
    Stats,
    Trip,
    TripCreate,
    TripPage,
    TripPatch,
    TripWarning,
)
from montaro_api.modules.trips.suggestions import (
    OVERNIGHT_CATEGORIES,
    Candidate,
    ElevationUnknownError,
    Route,
    Vertex,
    near_route,
    split,
)

GAP_THRESHOLD_M = 200
STAT_FIELDS = ("length_m", "ascent_m", "descent_m", "duration_s")
_GEOD = Geod(ellps="WGS84")

Position = tuple[float, float]


def _now() -> datetime:
    """Now at millisecond precision, which is what MongoDB stores."""
    stamp = m.now()
    return stamp.replace(microsecond=stamp.microsecond // 1000 * 1000)


def _not_found() -> AppError:
    return AppError("not_found", 404, "Trip not found.")


def item_not_found(day_number: int, field: str) -> AppError:
    return AppError(
        "trip_item_not_found",
        422,
        "A plan, trail or overnight place of the trip does not exist or is not yours.",
        {"day_number": day_number, "field": field},
    )


def _invalid_cursor() -> AppError:
    return AppError(
        "validation_error",
        422,
        "The request is not valid.",
        {"fields": [{"field": "cursor", "issue": "invalid"}]},
    )


# --- the things a day points to ---------------------------------------------------------------


def trail_ends(trail: Document) -> tuple[Position, Position] | None:
    """First and last position of the trail as stored (the forward direction)."""
    geom = trail.get("geom")
    if geom:
        lines = [geom["coordinates"]] if geom["type"] == "LineString" else geom["coordinates"]
        lines = [line for line in lines if line]
        if lines:
            first, last = lines[0][0], lines[-1][-1]
            return (first[0], first[1]), (last[0], last[1])
    start, end = trail.get("start_point"), trail.get("end_point")
    if start and end:
        a, b = start["coordinates"], end["coordinates"]
        return (a[0], a[1]), (b[0], b[1])
    return None


def plan_ends(plan: Document) -> tuple[Position, Position]:
    coordinates = plan["geometry"]["coordinates"]
    first, last = coordinates[0], coordinates[-1]
    return (first[0], first[1]), (last[0], last[1])


async def _plans(db: Database, user_id: uuid.UUID, ids: list[uuid.UUID]) -> dict[uuid.UUID, Any]:
    """The owner's plans only: a plan of someone else is never readable through a trip."""
    pipeline: list[Document] = [
        {"$match": {"_id": {"$in": ids}, "user_id": user_id}},
        {
            "$addFields": {
                "first": {"$arrayElemAt": ["$geometry.coordinates", 0]},
                "last": {"$arrayElemAt": ["$geometry.coordinates", -1]},
            }
        },
        {"$project": {"waypoints": 0, "geometry": 0}},
    ]
    cursor = await db[PLANS].aggregate(pipeline)
    return {p["_id"]: p async for p in cursor}


async def _trails(
    db: Database, ids: list[uuid.UUID], *, only_active: bool = False
) -> dict[uuid.UUID, Document]:
    query: Document = {"_id": {"$in": ids}, "status": {"$ne": "hidden"}}
    if only_active:
        query = {"_id": {"$in": ids}, "status": {"$nin": ["hidden", "retired"]}}
    return {t["_id"]: t async for t in db[m.TRAILS].find(query)}


async def _pois(db: Database, ids: list[uuid.UUID]) -> dict[uuid.UUID, Document]:
    return {p["_id"]: p async for p in db[m.POIS].find({"_id": {"$in": ids}, "status": "active"})}


async def check_items(db: Database, user_id: uuid.UUID, days: list[DayIn]) -> None:
    """`422 trip_item_not_found` unless every plan is the user's and every trail and POI exists
    (and is active)."""
    plans = await _plans(db, user_id, [d.plan_id for d in days if d.plan_id])
    trails = await _trails(db, [d.trail_id for d in days if d.trail_id], only_active=True)
    pois = await _pois(db, [d.overnight_poi_id for d in days if d.overnight_poi_id])
    for day in days:
        if day.plan_id and day.plan_id not in plans:
            raise item_not_found(day.day_number, "plan_id")
        if day.trail_id and day.trail_id not in trails:
            raise item_not_found(day.day_number, "trail_id")
        if day.overnight_poi_id and day.overnight_poi_id not in pois:
            raise item_not_found(day.day_number, "overnight_poi_id")


# --- building the answer ----------------------------------------------------------------------


def _day_stats(plan: Document | None, trail: TrailSummary | None) -> Stats | None:
    if plan is not None:
        return Stats(**{f: plan["stats"].get(f) for f in STAT_FIELDS})
    if trail is not None:
        return Stats(**{f: getattr(trail, f) for f in STAT_FIELDS})
    return None


def totals(days: list[Day]) -> Stats:
    """Sums; `null` for a figure when any day does not know it."""
    result: dict[str, int | None] = {}
    for field in STAT_FIELDS:
        values = [getattr(d.stats, field) if d.stats else None for d in days]
        result[field] = None if any(v is None for v in values) else sum(values)  # type: ignore[arg-type]
    return Stats(**result)


def warnings(ends: list[tuple[Position, Position] | None]) -> list[TripWarning]:
    """`day_not_connected` when the end of day N is more than 200 m (geodesic) from the start of
    day N+1. With an unknown end or start nothing can be said, so nothing is claimed."""
    found = []
    for index, (before, after) in enumerate(zip(ends, ends[1:], strict=False), start=1):
        if before is None or after is None:
            continue
        gap = _GEOD.inv(before[1][0], before[1][1], after[0][0], after[0][1])[2]
        if gap > GAP_THRESHOLD_M:
            found.append(TripWarning(code="day_not_connected", day_number=index, gap_m=round(gap)))
    return found


async def build_trips(
    db: Database, user_id: uuid.UUID, docs: list[Document], locale: str
) -> list[Trip]:
    days = [d for doc in docs for d in doc["days"]]
    plans = await _plans(db, user_id, [d["plan_id"] for d in days if d["plan_id"]])
    trail_docs = await _trails(db, [d["trail_id"] for d in days if d["trail_id"]])
    trail_list = list(trail_docs.values())
    trail_by_id = (
        {t.id: t for t in await trail_summaries(db, trail_list, locale)} if trail_list else {}
    )
    pois = await _pois(db, [d["overnight_poi_id"] for d in days if d["overnight_poi_id"]])

    result = []
    for doc in docs:
        out_days: list[Day] = []
        ends: list[tuple[Position, Position] | None] = []
        for d in sorted(doc["days"], key=lambda x: x["day_number"]):
            plan = plans.get(d["plan_id"]) if d["plan_id"] else None
            trail = trail_by_id.get(str(d["trail_id"])) if d["trail_id"] else None
            poi = pois.get(d["overnight_poi_id"]) if d["overnight_poi_id"] else None
            if plan is not None:
                ends.append(
                    ((plan["first"][0], plan["first"][1]), (plan["last"][0], plan["last"][1]))
                )
            elif trail is not None:
                ends.append(trail_ends(trail_docs[d["trail_id"]]))
            else:
                ends.append(None)
            out_days.append(
                Day(
                    day_number=d["day_number"],
                    plan=plan_summary(plan) if plan is not None else None,
                    trail=trail,
                    overnight_poi=OvernightPoi(
                        id=str(poi["_id"]), name=poi.get("name"), category=poi["category"]
                    )
                    if poi is not None
                    else None,
                    stats=_day_stats(plan, trail),
                    notes=d["notes"],
                )
            )
        result.append(
            Trip(
                id=doc["_id"],
                name=doc["name"],
                start_date=date.fromisoformat(doc["start_date"]) if doc["start_date"] else None,
                days=out_days,
                totals=totals(out_days),
                warnings=warnings(ends),
            )
        )
    return result


def _stored_days(days: list[DayIn]) -> list[Document]:
    return [
        {
            "day_number": d.day_number,
            "plan_id": d.plan_id,
            "trail_id": d.trail_id,
            "overnight_poi_id": d.overnight_poi_id,
            "notes": d.notes,
        }
        for d in sorted(days, key=lambda x: x.day_number)
    ]


# --- operations -------------------------------------------------------------------------------


async def create(db: Database, user_id: uuid.UUID, payload: TripCreate, locale: str) -> Trip:
    await check_items(db, user_id, payload.days)
    stamp = _now()
    doc: Document = {
        "_id": uuid.uuid4(),
        "user_id": user_id,
        "name": payload.name,
        "start_date": payload.start_date.isoformat() if payload.start_date else None,
        "days": _stored_days(payload.days),
        "created_at": stamp,
        "updated_at": stamp,
    }
    await db[TRIPS].insert_one(doc)
    return (await build_trips(db, user_id, [doc], locale))[0]


async def get_doc(db: Database, user_id: uuid.UUID, trip_id: uuid.UUID) -> Document:
    """Only the owner reads a trip; for anyone else it does not exist."""
    doc = await db[TRIPS].find_one({"_id": trip_id, "user_id": user_id})
    if doc is None:
        raise _not_found()
    return doc


async def get(db: Database, user_id: uuid.UUID, trip_id: uuid.UUID, locale: str) -> Trip:
    doc = await get_doc(db, user_id, trip_id)
    return (await build_trips(db, user_id, [doc], locale))[0]


async def update(
    db: Database, user_id: uuid.UUID, trip_id: uuid.UUID, patch: TripPatch, locale: str
) -> Trip:
    doc = await get_doc(db, user_id, trip_id)
    sent = patch.model_fields_set
    changes: dict[str, Any] = {}
    if "name" in sent:
        changes["name"] = patch.name
    if "start_date" in sent:
        changes["start_date"] = patch.start_date.isoformat() if patch.start_date else None
    if patch.days is not None:
        await check_items(db, user_id, patch.days)
        changes["days"] = _stored_days(patch.days)
    if changes:
        changes = {**m.touch(changes), "updated_at": _now()}
        await db[TRIPS].update_one({"_id": trip_id}, {"$set": changes})
        doc.update(changes)
    return (await build_trips(db, user_id, [doc], locale))[0]


async def delete(db: Database, user_id: uuid.UUID, trip_id: uuid.UUID) -> None:
    result = await db[TRIPS].delete_one({"_id": trip_id, "user_id": user_id})
    if result.deleted_count == 0:
        raise _not_found()


def _after(cursor: Cursor) -> Document:
    try:
        created_at = datetime.fromisoformat(str(cursor.k))
        last_id = uuid.UUID(cursor.id)
    except ValueError as exc:
        raise _invalid_cursor() from exc
    return {
        "$or": [
            {"created_at": {"$lt": created_at}},
            {"created_at": created_at, "_id": {"$lt": last_id}},
        ]
    }


async def list_trips(db: Database, user_id: uuid.UUID, page: PageParams, locale: str) -> TripPage:
    """The user's own trips, newest first."""
    query: Document = {"user_id": user_id}
    if page.cursor:
        query.update(_after(page.cursor))
    rows = [
        r
        async for r in db[TRIPS]
        .find(query)
        .sort([("created_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
    ]
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    next_cursor = (
        encode_cursor(rows[-1]["created_at"].isoformat(), rows[-1]["_id"]) if has_more else None
    )
    return TripPage(items=await build_trips(db, user_id, rows, locale), next_cursor=next_cursor)


# --- overnight suggestions and automatic split ------------------------------------------------

SUGGESTION_RADIUS_M = 1000
MAX_SUGGESTIONS = 20


def _day_not_found(day_number: int) -> AppError:
    return AppError("day_not_found", 404, "The trip has no such day.", {"day": day_number})


async def overnight_suggestions(
    db: Database, user_id: uuid.UUID, trip_id: uuid.UUID, day_number: int
) -> OvernightSuggestions:
    """Huts, shelters and camp sites at most 1000 m from the end of the day, nearest first.
    A day whose end is unknown (deleted plan or trail) has no suggestions to give: 422."""
    doc = await get_doc(db, user_id, trip_id)
    day = next((d for d in doc["days"] if d["day_number"] == day_number), None)
    if day is None:
        raise _day_not_found(day_number)
    end: Position | None = None
    if day["plan_id"]:
        plans = await _plans(db, user_id, [day["plan_id"]])
        plan = plans.get(day["plan_id"])
        end = (plan["last"][0], plan["last"][1]) if plan else None
    else:
        trails = await _trails(db, [day["trail_id"]])
        trail = trails.get(day["trail_id"])
        ends = trail_ends(trail) if trail else None
        end = ends[1] if ends else None
    if end is None:
        raise item_not_found(day_number, "plan_id" if day["plan_id"] else "trail_id")
    query: Document = {
        "status": "active",
        "category": {"$in": list(OVERNIGHT_CATEGORIES)},
        "geom": {
            "$nearSphere": {
                "$geometry": {"type": "Point", "coordinates": list(end)},
                "$maxDistance": SUGGESTION_RADIUS_M,
            }
        },
    }
    items = []
    async for poi in db[m.POIS].find(query).limit(MAX_SUGGESTIONS * 2):
        lon, lat = poi["geom"]["coordinates"][:2]
        distance = _GEOD.inv(end[0], end[1], lon, lat)[2]
        if distance > SUGGESTION_RADIUS_M:
            continue
        ele = poi.get("ele_m")
        items.append(
            OvernightSuggestion(
                id=str(poi["_id"]),
                name=poi.get("name"),
                category=poi["category"],
                distance_m=round(distance),
                ele_m=None if ele is None else round(ele),
            )
        )
    items.sort(key=lambda s: (s.distance_m, s.id))
    return OvernightSuggestions(day_number=day_number, items=items[:MAX_SUGGESTIONS])


async def _route_of(db: Database, user_id: uuid.UUID, body: SplitRequest) -> Route:
    if body.plan_id:
        plan = await db[PLANS].find_one({"_id": body.plan_id, "user_id": user_id})
        if plan is None:
            raise AppError("trip_item_not_found", 422, "The plan does not exist or is not yours.")
        points: list[Vertex] = [
            (c[0], c[1], c[2] if len(c) > 2 else None) for c in plan["geometry"]["coordinates"]
        ]
    else:
        trails = await _trails(db, [body.trail_id] if body.trail_id else [], only_active=True)
        trail = trails.get(body.trail_id) if body.trail_id else None
        if trail is None or not trail.get("geom"):
            raise AppError("trip_item_not_found", 422, "The trail does not exist.")
        data = await load_profile_data(db, trail)
        parts = track_points(lines_of(trail["geom"]), data)
        points = [vertex for part in parts for vertex in part]
    if len(points) < 2:
        raise AppError("trip_item_not_found", 422, "The route has no geometry.")
    try:
        return Route(points)
    except ElevationUnknownError as exc:
        raise AppError(
            "elevation_unknown",
            422,
            "The route has no elevations, so its days cannot be computed.",
        ) from exc


async def _overnight_candidates(db: Database, route: Route) -> list[Candidate]:
    lons = [v[0] for v in route.vertices]
    lats = [v[1] for v in route.vertices]
    margin = 0.01  # about 1 km, more than the 300 m tolerance
    west, east = min(lons) - margin, max(lons) + margin
    south, north = min(lats) - margin, max(lats) + margin
    box = {
        "type": "Polygon",
        "coordinates": [
            [[west, south], [east, south], [east, north], [west, north], [west, south]]
        ],
    }
    query: Document = {
        "status": "active",
        "category": {"$in": list(OVERNIGHT_CATEGORIES)},
        "geom": {"$geoWithin": {"$geometry": box}},
    }
    return [
        Candidate(
            id=str(p["_id"]),
            name=p.get("name"),
            category=p["category"],
            lon=p["geom"]["coordinates"][0],
            lat=p["geom"]["coordinates"][1],
        )
        async for p in db[m.POIS].find(query)
    ]


async def suggest_split(db: Database, user_id: uuid.UUID, body: SplitRequest) -> SplitProposal:
    """Days of about `target_hours`, cut at the OSM places to sleep within 300 m of the route.
    Nothing is saved: the client applies the proposal by updating its trip."""
    route = await _route_of(db, user_id, body)
    places = near_route(route, await _overnight_candidates(db, route))
    days = []
    for plan in split(route, places, body.target_hours):
        poi = plan.overnight.candidate if plan.overnight else None
        days.append(
            SplitDay(
                day_number=plan.day_number,
                length_m=plan.length_m,
                ascent_m=plan.ascent_m,
                descent_m=plan.descent_m,
                duration_s=plan.duration_s,
                end_distance_m=round(plan.end_m),
                overnight_poi=OvernightPoi(id=poi.id, name=poi.name, category=poi.category)
                if poi
                else None,
                geometry=[
                    [round(lon, 6), round(lat, 6), round(ele or 0.0, 1)]
                    for lon, lat, ele in route.slice(plan.start_m, plan.end_m)
                ],
            )
        )
    return SplitProposal(days=days)
