"""The `area_rules` collection (the SQL migration `area_rules_0001` of issue #182, ADR 0002).

One document per protected area (`_id` = `area_id`). A rule that was never filled in is stored as
`unknown`; `source_url` and `verified_at` are always present, because a rule without an official
source is never saved.
"""

from pymongo import IndexModel

AREA_RULES = "area_rules"

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    AREA_RULES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "area_id", "source_url", "verified_at"],
            "properties": {
                "_id": _UUID,
                "area_id": _UUID,
                "dogs": {"enum": ["allowed", "leashed", "forbidden", "unknown"]},
                "camping": {"enum": ["designated_only", "forbidden", "allowed", "unknown"]},
                "fires": {"enum": ["forbidden", "designated_only", "allowed", "unknown"]},
                "drones": {"enum": ["forbidden", "permit_required", "allowed", "unknown"]},
                "fee": {"enum": ["none", "required", "unknown"]},
                "fee_note": {"bsonType": ["string", "null"]},
                "other_ro": {"bsonType": ["string", "null"]},
                "other_en": {"bsonType": ["string", "null"]},
                "source_url": {"bsonType": "string"},
                "verified_at": {"bsonType": "date"},
                "updated_by": {"bsonType": ["binData", "null"]},
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES: dict[str, list[IndexModel]] = {}
