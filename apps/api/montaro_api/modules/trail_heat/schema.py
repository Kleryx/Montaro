"""Collection of the trail_heat module (new in MongoDB, no SQL source).

`trail_heat_segments` is the published layer: one document per trail segment that at least
`MIN_USERS` distinct people walked. It holds the segment geometry and a level only: never a user
id, an activity id, a count of people, a time or a date of an activity. It is rebuilt from scratch
by the job, so withdrawn consent or deleted activities disappear at the next run.
"""

from pymongo import ASCENDING, GEOSPHERE, IndexModel

TRAIL_HEAT_SEGMENTS = "trail_heat_segments"
LEVELS = ("low", "medium", "high")

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    TRAIL_HEAT_SEGMENTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "trail_id", "level", "geometry", "computed_at"],
            "properties": {
                "_id": _UUID,
                "trail_id": _UUID,
                "level": {"enum": list(LEVELS)},
                "geometry": {
                    "bsonType": "object",
                    "required": ["type", "coordinates"],
                    "properties": {
                        "type": {"enum": ["LineString"]},
                        "coordinates": {"bsonType": "array", "minItems": 2},
                    },
                },
                "computed_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    TRAIL_HEAT_SEGMENTS: [
        IndexModel([("geometry", GEOSPHERE)], name="ix_trail_heat_segments_geometry"),
        IndexModel([("trail_id", ASCENDING)], name="ix_trail_heat_segments_trail"),
    ]
}
