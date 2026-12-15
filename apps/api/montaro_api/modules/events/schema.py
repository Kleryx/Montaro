"""Collection of mountain events (marches, guided tours, meetups, trail clean-ups; issue #1043).

New collection, with no SQL equivalent: the issue describes the feature in prose. The shape
follows `marking_reports`: a `$jsonSchema` validator, the place on the map as GeoJSON with a
`2dsphere` index, and dates as midnight UTC of that day (MongoDB has no date-only type).

`user_id` (the proposer) is kept for the daily limit and for the account export and delete; it
never appears in a response. `status` is the admin verification (`pending` until an admin
approves); `hidden` is the moderation switch and keeps the status.
"""

from pymongo import ASCENDING, DESCENDING, GEOSPHERE, IndexModel

EVENTS = "events"
KINDS = ("march", "tour", "meetup", "cleanup", "other")
STATUSES = ("pending", "approved", "rejected")
MAX_TITLE = 120
MAX_PLACE = 120
MAX_ORGANIZER = 120
MAX_URL = 500
MAX_DESCRIPTION = 1000
MAX_NOTE = 500

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    EVENTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "title",
                "kind",
                "starts_on",
                "ends_on",
                "place_name",
                "geometry",
                "organizer_name",
                "official_url",
                "description",
                "status",
                "note",
                "hidden",
                "created_at",
                "updated_at",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "title": {"bsonType": "string", "minLength": 1, "maxLength": MAX_TITLE},
                "kind": {"enum": list(KINDS)},
                "starts_on": {"bsonType": "date"},
                "ends_on": {"bsonType": ["date", "null"]},
                "place_name": {"bsonType": "string", "minLength": 1, "maxLength": MAX_PLACE},
                "geometry": {
                    "bsonType": "object",
                    "required": ["type", "coordinates"],
                    "properties": {
                        "type": {"enum": ["Point"]},
                        "coordinates": {"bsonType": "array", "minItems": 2, "maxItems": 2},
                    },
                },
                "organizer_name": {
                    "bsonType": "string",
                    "minLength": 1,
                    "maxLength": MAX_ORGANIZER,
                },
                "official_url": {"bsonType": "string", "minLength": 1, "maxLength": MAX_URL},
                "description": {"bsonType": ["string", "null"], "maxLength": MAX_DESCRIPTION},
                "status": {"enum": list(STATUSES)},
                "note": {"bsonType": ["string", "null"], "maxLength": MAX_NOTE},
                "hidden": {"bsonType": "bool"},
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    EVENTS: [
        IndexModel([("geometry", GEOSPHERE)], name="ix_events_geometry"),
        IndexModel(
            [("status", ASCENDING), ("hidden", ASCENDING), ("starts_on", ASCENDING)],
            name="ix_events_public",
        ),
        IndexModel([("status", ASCENDING), ("created_at", DESCENDING)], name="ix_events_queue"),
        IndexModel(
            [("user_id", ASCENDING), ("created_at", ASCENDING)], name="ix_events_user"
        ),
    ]
}
