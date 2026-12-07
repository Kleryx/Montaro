"""Collection of multi-day trips (the SQL migration `trips_0001` of issue #135).

SQL -> MongoDB: the tables `trips` and `trip_days(trip_id, day_number, plan_id, trail_id,
overnight_poi_id, notes)` become one collection `trips` whose `days` array is embedded (a trip
has at most 30 days and a day never exists without its trip); `user_id -> users ON DELETE
CASCADE` is `delete.py`; the `CHECK` "exactly one of plan_id / trail_id" is enforced by the API
and by `minItems`/`maxItems` plus the `$jsonSchema` below (`oneOf` over the two ids). There is no
foreign key to plans, trails or POIs: a day keeps its reference when the target is later deleted
and then reads as unknown. `start_date` is stored as the string `YYYY-MM-DD` (BSON has no date
without a time). There is no `2dsphere` index: trips are read by id or by owner only.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

TRIPS = "trips"
MAX_DAYS = 30

_UUID = {"bsonType": "binData"}
_UUID_OR_NULL = {"bsonType": ["binData", "null"]}

VALIDATORS = {
    TRIPS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "name",
                "start_date",
                "days",
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "name": {"bsonType": "string", "minLength": 1, "maxLength": 120},
                "start_date": {"bsonType": ["string", "null"], "pattern": r"^\d{4}-\d{2}-\d{2}$"},
                "days": {
                    "bsonType": "array",
                    "minItems": 1,
                    "maxItems": MAX_DAYS,
                    "items": {
                        "bsonType": "object",
                        "required": [
                            "day_number",
                            "plan_id",
                            "trail_id",
                            "overnight_poi_id",
                            "notes",
                        ],
                        "properties": {
                            "day_number": {"bsonType": ["int", "long"], "minimum": 1},
                            "plan_id": _UUID_OR_NULL,
                            "trail_id": _UUID_OR_NULL,
                            "overnight_poi_id": _UUID_OR_NULL,
                            "notes": {"bsonType": ["string", "null"], "maxLength": 1000},
                        },
                        "oneOf": [
                            {
                                "properties": {
                                    "plan_id": {"bsonType": "binData"},
                                    "trail_id": {"bsonType": "null"},
                                }
                            },
                            {
                                "properties": {
                                    "plan_id": {"bsonType": "null"},
                                    "trail_id": {"bsonType": "binData"},
                                }
                            },
                        ],
                    },
                },
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    TRIPS: [
        IndexModel(
            [("user_id", ASCENDING), ("created_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_trips_user_created_at",
        ),
    ]
}
