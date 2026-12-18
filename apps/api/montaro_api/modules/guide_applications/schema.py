"""Applications of mountain guides who ask to be listed as verified (issue #1041, ADR 0002).

An application holds what the guide chooses to publish and, privately, the proof of the
attestation (an object in the private `data` bucket, never public). An admin checks it by hand;
only then does the guide appear, with the mark "verified" and the date. There is no SQL in the
issue; the one-open-application-per-user rule is a partial unique index on `user_id` where
`is_open` is true (statuses `uploading`, `pending`, `approved`).
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

GUIDE_APPLICATIONS = "guide_applications"
STATUSES = ("uploading", "pending", "approved", "rejected", "revoked")
OPEN_STATUSES = ("uploading", "pending", "approved")
LANGUAGES = (("ro", "en", "hu", "de", "fr", "it", "es", "uk", "ru", "sr"))
ATTESTATION_TYPES = ("application/pdf", "image/jpeg", "image/png")
MAX_ATTESTATION_BYTES = 5 * 1024 * 1024
MAX_BIO = 2000
MAX_LABEL = 200
MAX_AREAS = 20
MAX_URL = 300
MAX_NOTE = 1000
MAX_YEARS = 60

_UUID = {"bsonType": "binData"}
_NULLABLE_UUID = {"bsonType": ["binData", "null"]}
_NULLABLE_DATE = {"bsonType": ["date", "null"]}

VALIDATORS = {
    GUIDE_APPLICATIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "display_name",
                "display_name_normalized",
                "bio",
                "languages",
                "area_ids",
                "years_experience",
                "certification_label",
                "contact_url",
                "contact_public",
                "attestation",
                "status",
                "is_open",
                "published",
                "decided_by",
                "decided_at",
                "verified_at",
                "note",
                "created_at",
                "updated_at",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "display_name": {"bsonType": "string", "minLength": 2, "maxLength": 80},
                "display_name_normalized": {"bsonType": "string"},
                "bio": {"bsonType": ["string", "null"], "maxLength": MAX_BIO},
                "languages": {
                    "bsonType": "array",
                    "uniqueItems": True,
                    "items": {"enum": list(LANGUAGES)},
                },
                "area_ids": {
                    "bsonType": "array",
                    "uniqueItems": True,
                    "maxItems": MAX_AREAS,
                    "items": _UUID,
                },
                "years_experience": {"bsonType": ["int", "long"], "minimum": 0, "maximum": MAX_YEARS},
                "certification_label": {
                    "bsonType": "string",
                    "minLength": 1,
                    "maxLength": MAX_LABEL,
                },
                "contact_url": {"bsonType": ["string", "null"], "maxLength": MAX_URL},
                "contact_public": {"bsonType": "bool"},
                "attestation": {
                    "bsonType": ["object", "null"],
                    "required": ["key", "content_type", "size_bytes"],
                    "properties": {
                        "key": {"bsonType": "string"},
                        "content_type": {"enum": list(ATTESTATION_TYPES)},
                        "size_bytes": {"bsonType": ["int", "long"]},
                    },
                },
                "status": {"enum": list(STATUSES)},
                "is_open": {"bsonType": "bool"},
                "published": {"bsonType": "bool"},
                "decided_by": _NULLABLE_UUID,
                "decided_at": _NULLABLE_DATE,
                "verified_at": _NULLABLE_DATE,
                "note": {"bsonType": ["string", "null"], "maxLength": MAX_NOTE},
                "verification_note": {"bsonType": ["string", "null"], "maxLength": MAX_NOTE},
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    GUIDE_APPLICATIONS: [
        IndexModel(
            [("user_id", ASCENDING)],
            name="uq_guide_applications_one_open",
            unique=True,
            partialFilterExpression={"is_open": True},
        ),
        IndexModel(
            [("user_id", ASCENDING), ("created_at", DESCENDING)],
            name="ix_guide_applications_user",
        ),
        IndexModel(
            [("status", ASCENDING), ("created_at", ASCENDING), ("_id", ASCENDING)],
            name="ix_guide_applications_status_created",
        ),
        IndexModel(
            [
                ("status", ASCENDING),
                ("published", ASCENDING),
                ("display_name_normalized", ASCENDING),
                ("_id", ASCENDING),
            ],
            name="ix_guide_applications_public",
        ),
        IndexModel([("area_ids", ASCENDING)], name="ix_guide_applications_areas"),
    ]
}
