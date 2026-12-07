"""Collection of the data_deletion module: failed attempts of the daily deletion job.

One document per user whose deletion failed at least once; `_id` is the user's id. It is removed
when the user is deleted or cancels the deletion.
"""

from typing import Any

DELETION_ATTEMPTS = "deletion_attempts"

VALIDATORS: dict[str, Any] = {
    DELETION_ATTEMPTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "failures", "last_attempt_at"],
            "properties": {
                "_id": {"bsonType": "binData"},
                "failures": {"bsonType": ["int", "long"], "minimum": 1},
                "last_attempt_at": {"bsonType": "date"},
                "last_error": {"bsonType": ["string", "null"]},
                "ops_notified_at": {"bsonType": ["date", "null"]},
            },
        }
    }
}

INDEXES: dict[str, Any] = {}
