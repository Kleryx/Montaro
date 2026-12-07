"""Collection of exports (the SQL migration `data_export_0001` of issue #85).

`data_exports(id, user_id, status, created_at, finished_at, expires_at, s3_key, error)` becomes
one document per export. The `ON DELETE CASCADE` on users is `delete.py`.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

DATA_EXPORTS = "data_exports"
STATUSES = ("queued", "running", "ready", "failed", "expired")

_UUID = {"bsonType": "binData"}
_DATE = {"bsonType": "date"}
_NULLABLE_DATE = {"bsonType": ["date", "null"]}
_NULLABLE_STRING = {"bsonType": ["string", "null"]}

VALIDATORS = {
    DATA_EXPORTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "status", "created_at"],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "status": {"enum": list(STATUSES)},
                "created_at": _DATE,
                "finished_at": _NULLABLE_DATE,
                "expires_at": _NULLABLE_DATE,
                "s3_key": _NULLABLE_STRING,
                "error": _NULLABLE_STRING,
            },
        }
    }
}

INDEXES = {
    DATA_EXPORTS: [
        IndexModel(
            [("user_id", ASCENDING), ("created_at", DESCENDING)],
            name="ix_data_exports_user_created_at",
        ),
        IndexModel(
            [("status", ASCENDING), ("expires_at", ASCENDING)], name="ix_data_exports_expiry"
        ),
    ]
}
