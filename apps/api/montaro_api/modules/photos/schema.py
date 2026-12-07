"""Collections of photos (the SQL migration `photos_0001` of issue #54, ADR 0002)."""

from typing import Any

from pymongo import ASCENDING, DESCENDING, GEOSPHERE, IndexModel

PHOTOS = "photos"
PHOTO_UPLOADS = "photo_uploads"

CONTENT_TYPES = ("image/jpeg", "image/png", "image/webp", "image/heic")
TARGET_TYPES = ("trail", "poi", "report", "hazard", "marking_report")
STATUSES = ("processing", "visible", "pending_review", "rejected")
UPLOAD_STATUSES = ("pending", "completed")

_UUID = {"bsonType": "binData"}

VALIDATORS: dict[str, Any] = {
    PHOTOS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "author_id",
                "upload_id",
                "target_type",
                "target_id",
                "status",
                "caption",
                "alt_text",
                "location",
                "taken_at",
                "created_at",
                "updated_at",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "author_id": _UUID,
                "upload_id": _UUID,
                "target_type": {"enum": list(TARGET_TYPES)},
                "target_id": _UUID,
                "status": {"enum": list(STATUSES)},
                "rejected_reason": {"bsonType": ["string", "null"]},
                "caption": {"bsonType": ["string", "null"], "maxLength": 300},
                "alt_text": {"bsonType": ["string", "null"], "maxLength": 300},
                "location": {"bsonType": ["object", "null"]},
                "taken_at": {"bsonType": ["date", "null"]},
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    },
    PHOTO_UPLOADS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "content_type",
                "size_bytes",
                "target_type",
                "target_id",
                "status",
                "created_at",
                "expires_at",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "content_type": {"enum": list(CONTENT_TYPES)},
                "size_bytes": {"bsonType": ["int", "long"], "minimum": 1},
                "target_type": {"enum": list(TARGET_TYPES)},
                "target_id": _UUID,
                "status": {"enum": list(UPLOAD_STATUSES)},
                "created_at": {"bsonType": "date"},
                "expires_at": {"bsonType": "date"},
            },
        }
    },
}

INDEXES: dict[str, list[IndexModel]] = {
    PHOTOS: [
        IndexModel(
            [
                ("target_type", ASCENDING),
                ("target_id", ASCENDING),
                ("status", ASCENDING),
                ("created_at", DESCENDING),
            ],
            name="ix_photos_target",
        ),
        IndexModel([("author_id", ASCENDING), ("status", ASCENDING)], name="ix_photos_author"),
        IndexModel([("status", ASCENDING), ("created_at", ASCENDING)], name="ix_photos_status"),
        IndexModel(
            [("location", GEOSPHERE)],
            name="ix_photos_location",
            partialFilterExpression={"location": {"$type": "object"}},
        ),
    ],
    PHOTO_UPLOADS: [
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="ix_uploads_user"),
    ],
}
