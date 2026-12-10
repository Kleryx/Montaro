"""Trains arriving at and leaving from the stations near a trail, for one day.

Times come from the planned timetable (`transit_trips`): a stop at `s` seconds after midnight of
the service day falls on `service_day + s // 86400`, so a trip that started the evening before can
still arrive on the requested date.
"""

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.transit.models import TRAIL_TRANSIT, TRANSIT_STATIONS, TRANSIT_TRIPS
from montaro_api.modules.transit.schemas import (
    ArrivalOut,
    DataInfo,
    DepartureOut,
    StationLinkOut,
    StationOut,
    TrailTransit,
)

DAY_S = 86_400
LIMIT = 10
ARRIVALS_FROM_S = 5 * 3600
ARRIVALS_UNTIL_S = 12 * 3600
DEPARTURES_FROM_S = 12 * 3600
DEPARTURES_UNTIL_S = 24 * 3600
SOURCE = (
    "Mersul trenurilor: Informatică Feroviară, data.gov.ro. "
    "Conține informații publice în baza Licenței pentru Guvernare Deschisa v1.0."
)


def _clock(seconds: int) -> str:
    inside = seconds % DAY_S
    return f"{inside // 3600:02d}:{inside % 3600 // 60:02d}"


def _runs_on(trip: Document, stop_seconds: int, day: date) -> bool:
    """Does the trip's stop (at `stop_seconds` of its service day) fall on `day`?"""
    service_day = day - timedelta(days=stop_seconds // DAY_S)
    return service_day.isoformat() in trip["service_days"]


async def validity(db: Database) -> DataInfo | None:
    pipeline: list[dict[str, Any]] = [
        {
            "$group": {
                "_id": None,
                "valid_from": {"$min": "$valid_from"},
                "valid_until": {"$max": "$valid_until"},
            }
        }
    ]
    rows = await (await db[TRANSIT_TRIPS].aggregate(pipeline)).to_list(1)
    if not rows:
        return None
    return DataInfo(
        source=SOURCE,
        valid_from=rows[0]["valid_from"].date(),
        valid_until=rows[0]["valid_until"].date(),
    )


async def _station_events(
    db: Database, station_id: uuid.UUID, day: date, names: dict[uuid.UUID, str]
) -> tuple[list[tuple[int, ArrivalOut]], list[tuple[int, DepartureOut]]]:
    day_start = datetime(day.year, day.month, day.day, tzinfo=UTC)
    # A trip that started the day before may still arrive today, so valid_from is one day earlier.
    cursor = db[TRANSIT_TRIPS].find(
        {
            "stop_times.station_id": station_id,
            "valid_from": {"$lte": day_start},
            "valid_until": {"$gte": day_start - timedelta(days=1)},
        }
    )
    arrivals: list[tuple[int, ArrivalOut]] = []
    departures: list[tuple[int, DepartureOut]] = []
    async for trip in cursor:
        stops = trip["stop_times"]
        here = next((s for s in stops if s["station_id"] == station_id), None)
        if here is None:
            continue
        first, last = stops[0]["station_id"], stops[-1]["station_id"]
        arrival, departure = here.get("arrival_s"), here.get("departure_s")
        if (
            arrival is not None
            and ARRIVALS_FROM_S <= arrival % DAY_S < ARRIVALS_UNTIL_S
            and _runs_on(trip, arrival, day)
        ):
            arrivals.append(
                (
                    arrival % DAY_S,
                    ArrivalOut(
                        train_number=trip["train_number"],
                        category=trip.get("category"),
                        operator=trip["operator"],
                        time=_clock(arrival),
                        **{"from": names.get(first)},
                    ),
                )
            )
        if (
            departure is not None
            and DEPARTURES_FROM_S <= departure % DAY_S < DEPARTURES_UNTIL_S
            and _runs_on(trip, departure, day)
        ):
            departures.append(
                (
                    departure % DAY_S,
                    DepartureOut(
                        train_number=trip["train_number"],
                        category=trip.get("category"),
                        operator=trip["operator"],
                        time=_clock(departure),
                        to=names.get(last),
                    ),
                )
            )
    return arrivals, departures


async def _station_names(db: Database, trips_station_ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    found = db[TRANSIT_STATIONS].find({"_id": {"$in": list(trips_station_ids)}}, {"name": 1})
    return {s["_id"]: s["name"] async for s in found}


async def trail_transit(db: Database, trail: Document, day: date) -> TrailTransit:
    info = await validity(db)
    if info is None:
        return TrailTransit(stations=[], data=None)
    if not info.valid_from <= day <= info.valid_until:
        raise AppError(
            "date_out_of_range",
            422,
            "Nu avem mersul trenurilor pentru această dată.",
            {"min": info.valid_from.isoformat(), "max": info.valid_until.isoformat()},
        )
    links = await db[TRAIL_TRANSIT].find({"trail_id": trail["_id"]}).to_list(None)
    if not links:
        return TrailTransit(stations=[], data=info)
    stations = {
        s["_id"]: s
        async for s in db[TRANSIT_STATIONS].find({"_id": {"$in": [x["station_id"] for x in links]}})
    }
    links.sort(key=lambda x: (x["end_kind"] != "start", x["distance_m"]))
    cache: dict[uuid.UUID, tuple[list[Any], list[Any]]] = {}
    names: dict[uuid.UUID, str] = {}
    result: list[StationLinkOut] = []
    for link in links:
        station = stations.get(link["station_id"])
        if station is None or not station.get("geom"):
            continue
        sid = station["_id"]
        if sid not in cache:
            # Origins and destinations are named from the trips found for this station.
            origin_ids = {
                t["stop_times"][i]["station_id"]
                async for t in db[TRANSIT_TRIPS].find(
                    {"stop_times.station_id": sid}, {"stop_times.station_id": 1}
                )
                for i in (0, -1)
            }
            names.update(await _station_names(db, origin_ids - set(names)))
            cache[sid] = await _station_events(db, sid, day, names)
        arrivals, departures = cache[sid]
        lon, lat = station["geom"]["coordinates"][:2]
        result.append(
            StationLinkOut(
                station=StationOut(id=sid, name=station["name"], lon=lon, lat=lat),
                end_kind=link["end_kind"],
                distance_m=int(link["distance_m"]),
                arrivals=[a for _, a in sorted(arrivals, key=lambda x: x[0])[:LIMIT]],
                departures=[d for _, d in sorted(departures, key=lambda x: x[0])[:LIMIT]],
            )
        )
    return TrailTransit(stations=result, data=info)
