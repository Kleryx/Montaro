"""Collection of trail marking reports (the SQL migration `marking_reports_0001` of issue #211).

The SQL table becomes one MongoDB collection. The `CHECK` constraints on `kind`, `status` and
`text` become the `$jsonSchema` validator; `geometry Point` is GeoJSON with a `2dsphere` index;
the foreign keys to trails and users are checked in the service and cleaned up by `delete.py`
and the moderation handler. MongoDB has no date-only type: `observed_on` is stored as midnight
UTC of that day.

Two fields are not in the SQL description: `hidden` (the moderation queue hides a report without
losing its `status`) and `note` (the editors' note from `PATCH /admin/marking-reports/{id}`).
"""

from pymongo import ASCENDING, DESCENDING, GEOSPHERE, IndexModel

MARKING_REPORTS = "marking_reports"
KINDS = ("missing", "damaged", "confusing", "painted_over", "other")
STATUSES = ("open", "forwarded", "fixed", "rejected")
MAX_TEXT = 500
MAX_NOTE = 500

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    MARKING_REPORTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "trail_id",
                "user_id",
                "geometry",
                "kind",
                "text",
                "observed_on",
                "status",
                "note",
                "hidden",
                "created_at",
                "updated_at",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "trail_id": {"oneOf": [_UUID, {"bsonType": "null"}]},
                "user_id": _UUID,
                "geometry": {
                    "bsonType": "object",
                    "required": ["type", "coordinates"],
                    "properties": {
                        "type": {"enum": ["Point"]},
                        "coordinates": {"bsonType": "array", "minItems": 2, "maxItems": 2},
                    },
                },
                "kind": {"enum": list(KINDS)},
                "text": {"bsonType": ["string", "null"], "maxLength": MAX_TEXT},
                "observed_on": {"bsonType": "date"},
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
    MARKING_REPORTS: [
        IndexModel([("geometry", GEOSPHERE)], name="ix_marking_reports_geometry"),
        IndexModel(
            [("status", ASCENDING), ("hidden", ASCENDING), ("created_at", DESCENDING)],
            name="ix_marking_reports_status",
        ),
        IndexModel([("trail_id", ASCENDING)], name="ix_marking_reports_trail", sparse=True),
        IndexModel(
            [("user_id", ASCENDING), ("created_at", ASCENDING)], name="ix_marking_reports_user"
        ),
    ]
}
