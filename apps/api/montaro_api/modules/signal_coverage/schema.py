"""Collections of signal coverage (the SQL migration `signal_coverage_0001` of issue #146).

`signal_consents` has the user id as `_id` (the SQL primary key); `signal_cells` has the H3 cell
index as `_id`. The `tiles.signal` SQL function is replaced by `tiles.build_tile`.
"""

from pymongo import ASCENDING, GEOSPHERE, IndexModel

SIGNAL_CONSENTS = "signal_consents"
SIGNAL_SAMPLES = "signal_samples"
SIGNAL_CELLS = "signal_cells"
NETWORK_TYPES = ("none", "2g", "3g", "4g", "5g")

_UUID = {"bsonType": "binData"}
_NUMBER = ["double", "int", "long"]

VALIDATORS = {
    SIGNAL_CONSENTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "enabled", "updated_at"],
            "properties": {
                "_id": _UUID,
                "enabled": {"bsonType": "bool"},
                "updated_at": {"bsonType": "date"},
            },
        }
    },
    SIGNAL_SAMPLES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_hash", "recorded_at", "geom", "network_type"],
            "properties": {
                "_id": _UUID,
                "user_hash": {"bsonType": "binData"},
                "recorded_at": {"bsonType": "date"},
                "geom": {"bsonType": "object", "required": ["type", "coordinates"]},
                "network_type": {"enum": list(NETWORK_TYPES)},
                "signal_level": {"bsonType": ["int", "long", "null"], "minimum": 0, "maximum": 4},
                "carrier": {"bsonType": ["string", "null"]},
            },
        }
    },
    SIGNAL_CELLS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "geom", "has_data_share", "samples", "users", "updated_at"],
            "properties": {
                "_id": {"bsonType": "string"},
                "geom": {"bsonType": "object", "required": ["type", "coordinates"]},
                "has_data_share": {"bsonType": _NUMBER, "minimum": 0, "maximum": 100},
                "samples": {"bsonType": ["int", "long"], "minimum": 1},
                "users": {"bsonType": ["int", "long"], "minimum": 1},
                "updated_at": {"bsonType": "date"},
            },
        }
    },
}

INDEXES = {
    SIGNAL_SAMPLES: [
        IndexModel([("user_hash", ASCENDING)], name="ix_signal_samples_user"),
        IndexModel([("recorded_at", ASCENDING)], name="ix_signal_samples_recorded"),
    ],
    SIGNAL_CELLS: [IndexModel([("geom", GEOSPHERE)], name="ix_signal_cells_geom")],
}
