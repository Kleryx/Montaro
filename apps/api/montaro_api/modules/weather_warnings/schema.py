"""Collections of the weather warnings module.

Translation of the SQL migration `weather_warnings_0001` (ADR 0002): the join table
`weather_warning_areas(warning_id, area_id)` becomes the array `area_ids` on the warning, with a
multikey index. `weather_warning_feed` keeps the `ETag` of the last processed feed.
"""

from pymongo import ASCENDING, IndexModel

WEATHER_WARNINGS = "weather_warnings"
WEATHER_WARNING_FEED = "weather_warning_feed"
LEVELS = ("yellow", "orange", "red")

_DATE = {"bsonType": ["date", "null"]}
_TEXT = {"bsonType": ["string", "null"]}

VALIDATORS = {
    WEATHER_WARNINGS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "identifier", "event", "level", "area_ids", "fetched_at"],
            "properties": {
                "identifier": {"bsonType": "string"},
                "event": {"bsonType": "string"},
                "event_ro": _TEXT,
                "event_en": _TEXT,
                "level": {"enum": list(LEVELS)},
                "onset": _DATE,
                "expires": _DATE,
                "description_ro": _TEXT,
                "description_en": _TEXT,
                "area_desc": _TEXT,
                "url": _TEXT,
                "area_ids": {"bsonType": "array", "items": {"bsonType": "binData"}},
                "fetched_at": {"bsonType": "date"},
            },
        }
    },
    WEATHER_WARNING_FEED: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id"],
            "properties": {"etag": _TEXT, "fetched_at": {"bsonType": ["date", "null"]}},
        }
    },
}

INDEXES = {
    WEATHER_WARNINGS: [
        IndexModel([("identifier", ASCENDING)], name="uq_weather_warnings_identifier", unique=True),
        IndexModel([("area_ids", ASCENDING)], name="ix_weather_warnings_areas"),
        IndexModel([("expires", ASCENDING)], name="ix_weather_warnings_expires"),
    ]
}
