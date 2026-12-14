"""Collections of community hazard reports (the SQL migration `hazards_0001` of issue #47).

`hazard_confirmations` keeps one document per (hazard, user), unique; the `tiles.hazards` SQL
function is replaced by `tiles.build_tile`.
"""

from pymongo import ASCENDING, GEOSPHERE, IndexModel

HAZARDS = "hazards"
HAZARD_CONFIRMATIONS = "hazard_confirmations"
TYPES = ("bear", "sheepdog", "infrastructure", "rockfall", "fallen_tree", "flooding", "other")
STATUSES = ("visible", "hidden")

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    HAZARDS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "type",
                "geometry",
                "observed_at",
                "expires_at",
                "text",
                "author_id",
                "photo_ids",
                "status",
                "extended",
                "created_at",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "type": {"enum": list(TYPES)},
                "geometry": {"bsonType": "object", "required": ["type", "coordinates"]},
                "observed_at": {"bsonType": "date"},
                "expires_at": {"bsonType": "date"},
                "text": {"bsonType": "string", "minLength": 1, "maxLength": 500},
                "author_id": _UUID,
                "photo_ids": {"bsonType": "array", "items": _UUID},
                "status": {"enum": list(STATUSES)},
                "extended": {"bsonType": "bool"},
                "created_at": {"bsonType": "date"},
            },
        }
    },
    HAZARD_CONFIRMATIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "hazard_id", "user_id", "created_at"],
            "properties": {
                "_id": _UUID,
                "hazard_id": _UUID,
                "user_id": _UUID,
                "created_at": {"bsonType": "date"},
            },
        }
    },
}

INDEXES = {
    HAZARDS: [
        IndexModel([("geometry", GEOSPHERE)], name="ix_hazards_geometry"),
        IndexModel([("status", ASCENDING), ("expires_at", ASCENDING)], name="ix_hazards_active"),
        IndexModel([("author_id", ASCENDING), ("created_at", ASCENDING)], name="ix_hazards_author"),
    ],
    HAZARD_CONFIRMATIONS: [
        IndexModel(
            [("hazard_id", ASCENDING), ("user_id", ASCENDING)],
            name="uq_hazard_confirmations",
            unique=True,
        ),
        IndexModel([("user_id", ASCENDING)], name="ix_hazard_confirmations_user"),
    ],
}
