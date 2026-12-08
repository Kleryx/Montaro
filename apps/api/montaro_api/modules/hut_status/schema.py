"""Collections of the hut status module (the SQL migration `hut_status_0001` of issue #181).

`hut_status` is keyed by the POI id (`_id`), like the former `poi_id` primary key; the foreign
key to `pois` is checked by the service. `hut_status_history` is append-only.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

HUT_STATUS = "hut_status"
HUT_STATUS_HISTORY = "hut_status_history"
STATUSES = ("open", "closed", "unknown")
WATER = ("available", "unavailable", "unknown")
MAX_NOTE = 500

_UUID = {"bsonType": "binData"}
_NOTE = {"bsonType": ["string", "null"], "maxLength": MAX_NOTE}
_FIELDS = {
    "status": {"enum": list(STATUSES)},
    "water": {"enum": list(WATER)},
    "note_ro": _NOTE,
    "note_en": _NOTE,
    "updated_at": {"bsonType": "date"},
    "updated_by": {"bsonType": ["binData", "null"]},
}

VALIDATORS = {
    HUT_STATUS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "status", "water", "updated_at"],
            "properties": {"_id": _UUID, **_FIELDS},
        }
    },
    HUT_STATUS_HISTORY: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "poi_id", "status", "water", "updated_at"],
            "properties": {"poi_id": _UUID, **_FIELDS},
        }
    },
}

INDEXES = {
    HUT_STATUS_HISTORY: [
        IndexModel(
            [("poi_id", ASCENDING), ("updated_at", DESCENDING)],
            name="ix_hut_status_history_poi",
        )
    ]
}
