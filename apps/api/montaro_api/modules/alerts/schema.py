"""The `alerts` collection (SQL migrations `alerts_0001`/`alerts_0002` of issue #43, ADR 0002).

`alerts_0003` (issue #163) is the optional `recurrence` field: no data migration is needed,
because alerts without the field are read as not recurring.

`alert_trails` and `alert_areas` become the arrays `trail_ids` and `area_ids` on the alert, with
multikey indexes. The `tiles.alerts` SQL function is `tiles.build_tile` (served by the router).
"""

from pymongo import ASCENDING, GEOSPHERE, IndexModel

ALERTS = "alerts"
TYPES = (
    "closure",
    "weather",
    "avalanche",
    "wildlife",
    "rockfall",
    "water",
    "infrastructure",
    "other",
)
SEVERITIES = ("info", "warning", "critical")

_UUID = {"bsonType": "binData"}
_DATE = {"bsonType": "date"}
_TEXT = {"bsonType": "object", "required": ["ro", "en"]}

VALIDATORS = {
    ALERTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "type",
                "severity",
                "title",
                "body",
                "source",
                "published_at",
                "valid_from",
                "valid_until",
                "expired_at",
                "geometry",
                "trail_ids",
                "area_ids",
                "created_at",
                "updated_at",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "type": {"enum": list(TYPES)},
                "severity": {"enum": list(SEVERITIES)},
                "title": {**_TEXT, "properties": {"ro": {"bsonType": "string"}}},
                "body": {**_TEXT, "properties": {"ro": {"bsonType": "string"}}},
                "source": {
                    "bsonType": "object",
                    "required": ["name", "url"],
                    "properties": {
                        "name": {"bsonType": "string", "minLength": 1},
                        "url": {"bsonType": "string", "pattern": "^https://"},
                    },
                },
                "published_at": _DATE,
                "valid_from": _DATE,
                "valid_until": {"bsonType": ["date", "null"]},
                "expired_at": {"bsonType": ["date", "null"]},
                "geometry": {"bsonType": "object", "required": ["type", "coordinates"]},
                "trail_ids": {"bsonType": "array", "items": _UUID},
                "area_ids": {"bsonType": "array", "items": _UUID},
                "created_by": {"bsonType": ["binData", "null"]},
                # Optional (alerts_0003): a missing field means no recurrence.
                "recurrence": {
                    "bsonType": ["object", "null"],
                    "properties": {
                        "type": {"enum": ["yearly"]},
                        "from": {"bsonType": "string", "pattern": "^[0-9]{2}-[0-9]{2}$"},
                        "until": {"bsonType": "string", "pattern": "^[0-9]{2}-[0-9]{2}$"},
                    },
                },
            },
        }
    }
}

INDEXES = {
    ALERTS: [
        IndexModel([("geometry", GEOSPHERE)], name="ix_alerts_geometry"),
        IndexModel([("trail_ids", ASCENDING)], name="ix_alerts_trail_ids"),
        IndexModel([("area_ids", ASCENDING)], name="ix_alerts_area_ids"),
        IndexModel(
            [("valid_from", ASCENDING), ("valid_until", ASCENDING)], name="ix_alerts_validity"
        ),
    ]
}
