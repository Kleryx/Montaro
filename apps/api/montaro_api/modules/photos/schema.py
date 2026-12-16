"""Collections of photos (the SQL migration `photos_0001` of issue #54, ADR 0002)."""

from typing import Any

from pymongo import ASCENDING, DESCENDING, GEOSPHERE, IndexModel

PHOTOS = "photos"
PHOTO_UPLOADS = "photo_uploads"
# The cover an editor chose for a trail (#638); `_id` is the trail id. Without one, the cover is
# the most recent visible photo of the trail.
TRAIL_COVERS = "trail_covers"

CONTENT_TYPES = ("image/jpeg", "image/png", "image/webp", "image/heic")
TARGET_TYPES = ("trail", "poi", "report", "hazard", "marking_report")
STATUSES = ("processing", "visible", "pending_review", "rejected")
UPLOAD_STATUSES = ("pending", "completed")
# Where a photo comes from: uploaded by a user, or brought in by an import (#741).
SOURCES = ("user", "import")
# The last storage report of the cleanup job; `_id` is always "latest".
PHOTO_STORAGE_REPORTS = "photo_storage_reports"
# Imported photos can also hang on a protected area or a massif (not allowed for user uploads).
PHOTO_TARGET_TYPES = (*TARGET_TYPES, "area", "post")
# An upload for a community post is made before the post exists: it hangs on the author until the
# post (or the photo added to a post) is saved (#1345). It can be completed only by the community.
UPLOAD_TARGET_TYPES = (*TARGET_TYPES, "user")
# Providers of imported photos (#747); the credit of each photo says which one it came from.
IMPORT_PROVIDERS = ("commons", "flickr", "openverse", "mapillary")
# What an imported photo can be linked to.
LINK_TYPES = ("trail", "poi", "area")

_UUID = {"bsonType": "binData"}
_UUID_OR_NULL = {"bsonType": ["binData", "null"]}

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
                "target_type": {"enum": list(PHOTO_TARGET_TYPES)},
                "target_id": _UUID,
                "status": {"enum": list(STATUSES)},
                "rejected_reason": {"bsonType": ["string", "null"]},
                "source": {"enum": list(SOURCES)},
                "size_bytes": {"bsonType": ["int", "long", "null"]},
                "files_deleted_at": {"bsonType": ["date", "null"]},
                # Imported photos only (#747). `import_key` is "<provider>:<id in the source>".
                "import_key": {"bsonType": "string"},
                "credit": {
                    "bsonType": "object",
                    "required": ["provider", "source_id", "source_url", "license"],
                    "properties": {
                        "provider": {"enum": list(IMPORT_PROVIDERS)},
                        "source_id": {"bsonType": "string"},
                        "source_url": {"bsonType": "string"},
                        "author": {"bsonType": ["string", "null"]},
                        "author_url": {"bsonType": ["string", "null"]},
                        "license": {"bsonType": "string"},
                        "license_url": {"bsonType": ["string", "null"]},
                    },
                },
                "subject_location": {"bsonType": ["object", "null"]},
                "heading": {"bsonType": ["double", "int", "null"], "minimum": 0, "maximum": 360},
                "links": {
                    "bsonType": "array",
                    "items": {
                        "bsonType": "object",
                        "required": ["type", "id", "distance_m"],
                        "properties": {
                            "type": {"enum": list(LINK_TYPES)},
                            "id": _UUID,
                            "distance_m": {"bsonType": ["double", "int", "long"]},
                            "via": {"bsonType": "string"},
                        },
                    },
                },
                # Photos of a community post (#1345): the post, the place the author chose (a
                # trail, peak or hut; never read from the file) and the "this photo is mine" box.
                "post_id": _UUID_OR_NULL,
                "place": {
                    "bsonType": ["object", "null"],
                    "properties": {"kind": {"enum": ["trail", "peak", "hut"]}, "id": _UUID},
                },
                "own_content": {"bsonType": "bool"},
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
                "target_type": {"enum": list(UPLOAD_TARGET_TYPES)},
                "target_id": _UUID,
                "status": {"enum": list(UPLOAD_STATUSES)},
                "created_at": {"bsonType": "date"},
                "expires_at": {"bsonType": "date"},
            },
        }
    },
    PHOTO_STORAGE_REPORTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "run_at"],
            "properties": {"run_at": {"bsonType": "date"}},
        }
    },
    TRAIL_COVERS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "photo_id", "set_by", "set_at"],
            "properties": {
                "_id": _UUID,
                "photo_id": _UUID,
                "set_by": _UUID,
                "set_at": {"bsonType": "date"},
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
        IndexModel([("source", ASCENDING), ("created_at", DESCENDING)], name="ix_photos_source"),
        IndexModel(
            [("location", GEOSPHERE)],
            name="ix_photos_location",
            partialFilterExpression={"location": {"$type": "object"}},
        ),
        # One imported photo per provider and id: a repeated import never doubles it (#747).
        IndexModel(
            [("import_key", ASCENDING)],
            name="uq_photos_import_key",
            unique=True,
            partialFilterExpression={"import_key": {"$type": "string"}},
        ),
        IndexModel(
            [("subject_location", GEOSPHERE)],
            name="ix_photos_subject_location",
            partialFilterExpression={"subject_location": {"$type": "object"}},
        ),
        IndexModel([("links.type", ASCENDING), ("links.id", ASCENDING)], name="ix_photos_links"),
        # The photo grids of the community (#1345): by author and by place, newest first.
        IndexModel(
            [("author_id", ASCENDING), ("created_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_photos_author_recent",
            partialFilterExpression={"post_id": {"$type": "binData"}},
        ),
        IndexModel(
            [("place.kind", ASCENDING), ("place.id", ASCENDING), ("created_at", DESCENDING)],
            name="ix_photos_place",
            partialFilterExpression={"post_id": {"$type": "binData"}},
        ),
        IndexModel([("post_id", ASCENDING)], name="ix_photos_post", sparse=True),
    ],
    PHOTO_UPLOADS: [
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="ix_uploads_user"),
    ],
}
