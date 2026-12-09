"""Collections of the transit module.

Translation of the SQL migration `transit_0001` (ADR 0002):
- `transit_stations` keeps `code` unique and `poi_id`/`geom` (null when the station is unmatched);
- `transit_stop_times(trip_id, station_id, seq, arrival_s, departure_s)` becomes the array
  `stop_times` inside `transit_trips` (a trip has a few dozen stops and is always read whole),
  as proposed in `docs/cercetare/mers-trenuri.md`;
- `service_days jsonb` becomes an array of `YYYY-MM-DD` strings;
- `trail_transit(trail_id, station_id, end_kind, distance_m)` stays a collection.
"""

from pymongo import ASCENDING, GEOSPHERE, IndexModel

from montaro_api.modules.transit.models import (
    END_KINDS,
    TRAIL_TRANSIT,
    TRANSIT_STATIONS,
    TRANSIT_TRIPS,
)

_UUID = {"bsonType": "binData"}
_SECONDS = {"bsonType": ["int", "long", "null"]}

VALIDATORS = {
    TRANSIT_STATIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "code", "name", "name_normalized"],
            "properties": {
                "_id": _UUID,
                "code": {"bsonType": "string"},
                "name": {"bsonType": "string"},
                "name_normalized": {"bsonType": "string"},
                "poi_id": {"bsonType": ["binData", "null"]},
                "geom": {"bsonType": ["object", "null"]},
            },
        }
    },
    TRANSIT_TRIPS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id", "operator", "train_number", "valid_from", "valid_until",
                "service_days", "stop_times",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "operator": {"bsonType": "string"},
                "train_number": {"bsonType": "string"},
                "category": {"bsonType": ["string", "null"]},
                "valid_from": {"bsonType": "date"},
                "valid_until": {"bsonType": "date"},
                "service_days": {"bsonType": "array", "items": {"bsonType": "string"}},
                "run_id": {"bsonType": ["binData", "null"]},
                "stop_times": {
                    "bsonType": "array",
                    "items": {
                        "bsonType": "object",
                        "required": ["station_id", "seq"],
                        "properties": {
                            "station_id": _UUID,
                            "seq": {"bsonType": ["int", "long"]},
                            "arrival_s": _SECONDS,
                            "departure_s": _SECONDS,
                        },
                    },
                },
            },
        }
    },
    TRAIL_TRANSIT: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["trail_id", "station_id", "end_kind", "distance_m"],
            "properties": {
                "trail_id": _UUID,
                "station_id": _UUID,
                "end_kind": {"enum": list(END_KINDS)},
                "distance_m": {"bsonType": ["int", "long"], "minimum": 0},
            },
        }
    },
}

INDEXES = {
    TRANSIT_STATIONS: [
        IndexModel([("code", ASCENDING)], name="uq_transit_stations_code", unique=True),
        IndexModel([("name_normalized", ASCENDING)], name="ix_transit_stations_name"),
        IndexModel([("geom", GEOSPHERE)], name="ix_transit_stations_geom", sparse=True),
    ],
    TRANSIT_TRIPS: [
        IndexModel(
            [("operator", ASCENDING), ("train_number", ASCENDING)], name="ix_transit_trips_train"
        ),
        IndexModel([("stop_times.station_id", ASCENDING)], name="ix_transit_trips_stations"),
    ],
    TRAIL_TRANSIT: [
        IndexModel(
            [("trail_id", ASCENDING), ("station_id", ASCENDING), ("end_kind", ASCENDING)],
            name="uq_trail_transit",
            unique=True,
        ),
        IndexModel([("station_id", ASCENDING)], name="ix_trail_transit_station"),
    ],
}
