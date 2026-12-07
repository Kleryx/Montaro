"""Collection of trail condition reports (the SQL migration `trail_reports_0001` of issue #94).

MongoDB has no date-only type: `hiked_on` is stored as midnight UTC of that day. The SQL
`CHECK` constraints on `conditions` and `text` become the `$jsonSchema` validator; the foreign
keys to trails and users are checked in the service and cleaned up by `delete.py` and the
moderation handler.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

TRAIL_REPORTS = "trail_reports"
CONDITIONS = (
    "good",
    "snow",
    "ice",
    "mud",
    "fallen_trees",
    "damaged_marking",
    "water_source_dry",
    "water_source_ok",
    "high_water",
    "rockfall",
    "closed",
)
STATUSES = ("visible", "hidden")
MAX_CONDITIONS = 6
MAX_TEXT = 1000

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    TRAIL_REPORTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "trail_id",
                "author_id",
                "hiked_on",
                "conditions",
                "text",
                "status",
                "created_at",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "trail_id": _UUID,
                "author_id": _UUID,
                "hiked_on": {"bsonType": "date"},
                "conditions": {
                    "bsonType": "array",
                    "minItems": 1,
                    "maxItems": MAX_CONDITIONS,
                    "uniqueItems": True,
                    "items": {"enum": list(CONDITIONS)},
                },
                "text": {"bsonType": ["string", "null"], "maxLength": MAX_TEXT},
                "status": {"enum": list(STATUSES)},
                "created_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    TRAIL_REPORTS: [
        IndexModel(
            [
                ("trail_id", ASCENDING),
                ("status", ASCENDING),
                ("hiked_on", DESCENDING),
                ("created_at", DESCENDING),
                ("_id", DESCENDING),
            ],
            name="ix_trail_reports_trail_hiked_on",
        ),
        IndexModel(
            [("author_id", ASCENDING), ("created_at", ASCENDING)],
            name="ix_trail_reports_author",
        ),
    ]
}
