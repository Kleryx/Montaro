"""Collections of the activities module (the SQL migration `activities_0001` of issue #139).

SQL -> MongoDB: the tables `activities` and `activity_tracks(activity_id, points bytea)` become
two collections. `profile` and `splits` (jsonb) are embedded documents/arrays; the geometry
(`LineString`, simplified to 5 m) is GeoJSON with a `2dsphere` index; the raw points stay in
`activity_tracks.points` as binary (zlib-compressed, see `processing.pack_points`).
`UNIQUE (user_id, client_id)` is a unique index; `user_id -> users ON DELETE CASCADE` and
`activity_id -> activities ON DELETE CASCADE` are `delete.py` and `service.delete`. There is no
foreign key to plans or trails: the references are checked when an activity is created and a
later deletion of the target leaves the activity readable (`trail` then reads as `null`).
Figures that cannot be known (no elevations at all) are `null`, never 0.
"""

from pymongo import ASCENDING, DESCENDING, GEOSPHERE, IndexModel

ACTIVITIES = "activities"
ACTIVITY_TRACKS = "activity_tracks"

ACTIVITY_TYPES = (
    "hiking",
    "mtb",
    "bicycle",
    "running",
    "ski_touring",
    "snowshoe",
    "via_ferrata",
    "other",
)
VISIBILITIES = ("private", "link", "public")
SOURCES = (
    "recorded",
    "gpx",
    "fit",
    "tcx",
    "strava",
    "garmin",
    "suunto",
    "coros",
    "polar",
    "wahoo",
)
ELEVATION_SOURCES = ("dem", "gps")

_UUID = {"bsonType": "binData"}
_UUID_OR_NULL = {"bsonType": ["binData", "null"]}
_NUMBER = {"bsonType": ["int", "long", "double", "decimal"]}
_NUMBER_OR_NULL = {"bsonType": ["int", "long", "double", "decimal", "null"]}

VALIDATORS = {
    ACTIVITIES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "client_id",
                "type",
                "name",
                "started_at",
                "finished_at",
                "distance_m",
                "moving_time_s",
                "elapsed_time_s",
                "visibility",
                "source",
                "geometry",
                "profile",
                "splits",
                "elevation_source",
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "client_id": _UUID,
                "type": {"enum": list(ACTIVITY_TYPES)},
                "name": {"bsonType": "string", "minLength": 1, "maxLength": 120},
                "started_at": {"bsonType": "date"},
                "finished_at": {"bsonType": "date"},
                "distance_m": _NUMBER,
                "moving_time_s": _NUMBER,
                "elapsed_time_s": _NUMBER,
                "ascent_m": _NUMBER_OR_NULL,
                "descent_m": _NUMBER_OR_NULL,
                "min_ele_m": _NUMBER_OR_NULL,
                "max_ele_m": _NUMBER_OR_NULL,
                "visibility": {"enum": list(VISIBILITIES)},
                "source": {"enum": list(SOURCES)},
                "notes": {"bsonType": ["string", "null"], "maxLength": 5000},
                "trail_id": _UUID_OR_NULL,
                "plan_id": _UUID_OR_NULL,
                "geometry": {
                    "bsonType": "object",
                    "required": ["type", "coordinates"],
                    "properties": {
                        "type": {"enum": ["LineString"]},
                        "coordinates": {"bsonType": "array", "minItems": 2},
                    },
                },
                "profile": {
                    "bsonType": "object",
                    "required": ["distances_m", "elevations_m"],
                    "properties": {
                        "distances_m": {"bsonType": "array"},
                        "elevations_m": {"bsonType": "array"},
                        "positions": {"bsonType": "array"},
                    },
                },
                "splits": {"bsonType": "array"},
                "elevation_source": {"enum": list(ELEVATION_SOURCES)},
                # True for Strava imports: never part of aggregate statistics or AI features.
                "exclude_from_aggregates": {"bsonType": "bool"},
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    },
    ACTIVITY_TRACKS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "activity_id", "points"],
            "properties": {
                "_id": _UUID,
                "activity_id": _UUID,
                "points": {"bsonType": "binData"},
            },
        }
    },
}

INDEXES = {
    ACTIVITIES: [
        IndexModel(
            [("user_id", ASCENDING), ("client_id", ASCENDING)],
            name="ux_activities_user_client",
            unique=True,
        ),
        IndexModel(
            [("user_id", ASCENDING), ("started_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_activities_user_started_at",
        ),
        IndexModel([("geometry", GEOSPHERE)], name="ix_activities_geometry"),
    ],
    ACTIVITY_TRACKS: [
        IndexModel([("activity_id", ASCENDING)], name="ux_activity_tracks_activity", unique=True),
    ],
}
