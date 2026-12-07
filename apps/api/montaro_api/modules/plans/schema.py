"""Collection of saved plans (the SQL migration `plans_0001` of issue #108).

SQL -> MongoDB: the table `plans` becomes one collection; `user_id -> users ON DELETE CASCADE`
is `delete.py`; `waypoints jsonb` and `stats jsonb` are embedded; `geometry LineStringZ` is a
GeoJSON LineString (2 or 3 values per position). There is no `2dsphere` index: plans are only
read by id or by owner, never by place, and the third (elevation) value of a position is not
accepted by every geospatial index.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

PLANS = "plans"
PROFILES = ("hiking", "mtb", "bicycle", "running")
VISIBILITIES = ("private", "link")

_UUID = {"bsonType": "binData"}
_NUMBER_OR_NULL = {"bsonType": ["int", "long", "null"]}

VALIDATORS = {
    PLANS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "name",
                "description",
                "profile",
                "waypoints",
                "geometry",
                "stats",
                "visibility",
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "name": {"bsonType": "string", "minLength": 1, "maxLength": 120},
                "description": {"bsonType": ["string", "null"], "maxLength": 2000},
                "profile": {"enum": list(PROFILES)},
                "waypoints": {"bsonType": "array"},
                "geometry": {
                    "bsonType": "object",
                    "required": ["type", "coordinates"],
                    "properties": {
                        "type": {"enum": ["LineString"]},
                        "coordinates": {"bsonType": "array"},
                    },
                },
                "stats": {
                    "bsonType": "object",
                    "required": [
                        "length_m",
                        "ascent_m",
                        "descent_m",
                        "duration_s",
                        "min_ele_m",
                        "max_ele_m",
                    ],
                    "properties": {
                        "length_m": {"bsonType": ["int", "long"]},
                        "ascent_m": _NUMBER_OR_NULL,
                        "descent_m": _NUMBER_OR_NULL,
                        "duration_s": _NUMBER_OR_NULL,
                        "min_ele_m": _NUMBER_OR_NULL,
                        "max_ele_m": _NUMBER_OR_NULL,
                    },
                },
                # "public" is deliberately not allowed for plans.
                "visibility": {"enum": list(VISIBILITIES)},
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    PLANS: [
        IndexModel(
            [("user_id", ASCENDING), ("created_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_plans_user_created_at",
        ),
    ]
}
