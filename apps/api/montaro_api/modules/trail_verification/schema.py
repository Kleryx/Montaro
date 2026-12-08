"""The `trail_verifications` collection (the SQL migration `trail_verification_0001`, ADR 0002).

One document per trail (`_id` = `trail_id`). `geometry_hash_at_verification` is the hash of the
trail geometry when it was verified; the public API compares it with the current hash to tell that
the trail changed in OSM afterwards (`stale`).
"""

from pymongo import DESCENDING, IndexModel

TRAIL_VERIFICATIONS = "trail_verifications"

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    TRAIL_VERIFICATIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "trail_id",
                "verified_at",
                "method",
                "geometry_hash_at_verification",
            ],
            "properties": {
                "_id": _UUID,
                "trail_id": _UUID,
                "verified_at": {"bsonType": "date"},
                "method": {"enum": ["field", "official_source"]},
                "source_url": {"bsonType": ["string", "null"]},
                "note": {"bsonType": ["string", "null"]},
                "verified_by": {"bsonType": ["binData", "null"]},
                "geometry_hash_at_verification": {"bsonType": "string"},
            },
        }
    }
}

INDEXES = {
    TRAIL_VERIFICATIONS: [
        IndexModel(
            [("verified_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_trail_verifications_verified_at",
        )
    ]
}
