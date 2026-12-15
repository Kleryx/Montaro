"""Collections of the hut status module (the SQL migration `hut_status_0001` of issue #181).

`hut_status` is keyed by the POI id (`_id`), like the former `poi_id` primary key; the foreign
key to `pois` is checked by the service. `hut_status_history` is append-only.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

HUT_STATUS = "hut_status"
HUT_STATUS_HISTORY = "hut_status_history"
# The hut's published schedule (#793): found in public sources, or set by the keeper.
HUT_PROGRAMS = "hut_programs"
PROGRAM_STATES = ("all_year", "seasonal", "closed", "unknown")
PROGRAM_ORIGINS = ("public_source", "keeper")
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
    HUT_PROGRAMS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "state", "origin", "checked_at"],
            "properties": {
                "_id": _UUID,
                "state": {"enum": list(PROGRAM_STATES)},
                "months": {
                    "bsonType": ["array", "null"],
                    "items": {"bsonType": "int", "minimum": 1, "maximum": 12},
                },
                "phones": {"bsonType": "array", "items": {"bsonType": "string", "maxLength": 40}},
                "website": {"bsonType": ["string", "null"], "maxLength": 300},
                "note_ro": _NOTE,
                "note_en": _NOTE,
                # Indicative prices written by the keeper (#1042), free text in both languages.
                "prices_ro": _NOTE,
                "prices_en": _NOTE,
                "sources": {"bsonType": "array", "items": {"bsonType": "string", "maxLength": 500}},
                "source_date": {"bsonType": ["string", "null"]},
                "origin": {"enum": list(PROGRAM_ORIGINS)},
                "checked_at": {"bsonType": "date"},
                "updated_by": {"bsonType": ["binData", "null"]},
            },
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
