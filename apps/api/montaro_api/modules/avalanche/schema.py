"""The `avalanche_bulletins` collection.

Translation of the SQL migration `avalanche_0001` (ADR 0002): the join table
`avalanche_bulletin_areas(bulletin_id, area_id)` becomes the array `area_ids` on the bulletin,
with a multikey index.
"""

from pymongo import ASCENDING, IndexModel

AVALANCHE_BULLETINS = "avalanche_bulletins"

_UUID = {"bsonType": "binData"}
_DATE = {"bsonType": "date"}
_LEVEL = {"bsonType": "int", "minimum": 1, "maximum": 5}

VALIDATORS = {
    AVALANCHE_BULLETINS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "valid_from",
                "valid_until",
                "level_below",
                "level_above",
                "elevation_threshold_m",
                "source_name",
                "source_url",
                "published_at",
                "area_ids",
                "created_at",
                "updated_at",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "valid_from": _DATE,
                "valid_until": _DATE,
                "level_below": _LEVEL,
                "level_above": _LEVEL,
                "elevation_threshold_m": {"bsonType": "int", "minimum": 1},
                "source_name": {"bsonType": "string", "minLength": 1},
                "source_url": {"bsonType": "string", "pattern": "^https://"},
                "published_at": _DATE,
                "note_ro": {"bsonType": ["string", "null"]},
                "note_en": {"bsonType": ["string", "null"]},
                "area_ids": {"bsonType": "array", "items": _UUID},
                "created_by": {"bsonType": ["binData", "null"]},
            },
        }
    }
}

INDEXES = {
    AVALANCHE_BULLETINS: [
        IndexModel([("area_ids", ASCENDING)], name="ix_avalanche_bulletins_area_ids"),
        IndexModel(
            [("valid_from", ASCENDING), ("valid_until", ASCENDING)],
            name="ix_avalanche_bulletins_validity",
        ),
    ]
}
