"""Collection of privacy zones (the SQL migration `privacy_0001` of issue #113).

`privacy_zones(id, user_id, label, center geometry(Point,4326), radius_m, created_at)` becomes a
collection with a `$jsonSchema` validator; `center` is a GeoJSON Point with a `2dsphere` index.
The `ON DELETE CASCADE` on users is `delete.py`.
"""

from pymongo import ASCENDING, GEOSPHERE, IndexModel

PRIVACY_ZONES = "privacy_zones"
# Consent to the "most walked trails" map layer (#717): a document exists only while the user
# agrees (its `_id` is the user id); turning the setting off deletes it. Off by default.
TRAIL_HEAT_OPT_INS = "trail_heat_opt_ins"
# Consent to show the plan badge to other people (#744): a document exists only while the user
# agrees (its `_id` is the user id). Off by default, so nobody's plan is exposed without a choice.
PLAN_BADGE_OPT_INS = "plan_badge_opt_ins"
# Consent to appear in the "new members" carousel of the landing page (#1177): a document exists
# only while the user agrees (its `_id` is the user id). Off by default, so nobody's name is shown
# publicly without a choice.
MEMBER_OPT_INS = "member_opt_ins"
ALLOWED_RADII_M = (200, 500, 1000)

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    MEMBER_OPT_INS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "created_at"],
            "properties": {"_id": _UUID, "created_at": {"bsonType": "date"}},
        }
    },
    PLAN_BADGE_OPT_INS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "created_at"],
            "properties": {"_id": _UUID, "created_at": {"bsonType": "date"}},
        }
    },
    TRAIL_HEAT_OPT_INS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "created_at"],
            "properties": {"_id": _UUID, "created_at": {"bsonType": "date"}},
        }
    },
    PRIVACY_ZONES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "label", "center", "radius_m", "created_at"],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "label": {"bsonType": "string", "minLength": 1, "maxLength": 40},
                "center": {
                    "bsonType": "object",
                    "required": ["type", "coordinates"],
                    "properties": {
                        "type": {"enum": ["Point"]},
                        "coordinates": {
                            "bsonType": "array",
                            "minItems": 2,
                            "maxItems": 2,
                            "items": {"bsonType": ["double", "int", "long"]},
                        },
                    },
                },
                "radius_m": {"enum": list(ALLOWED_RADII_M)},
                "created_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    PRIVACY_ZONES: [
        IndexModel(
            [("user_id", ASCENDING), ("created_at", ASCENDING), ("_id", ASCENDING)],
            name="ix_privacy_zones_user_created_at",
        ),
        IndexModel([("center", GEOSPHERE)], name="ix_privacy_zones_center"),
    ]
}
