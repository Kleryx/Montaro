"""Collection `osm_notes`: one row per note sent, only to enforce the daily limit and to let
people export or delete their own history.

The text and the position of a note are not stored: the note is public on OpenStreetMap and
the location stays private to the user (the table the issue implies does not exist in SQL
either; this is the MongoDB equivalent of a counter).
"""

from pymongo import ASCENDING, IndexModel

OSM_NOTES = "osm_notes"

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    OSM_NOTES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "created_at"],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                # `null` while the request to OSM is in flight (the slot is reserved).
                "note_id": {"bsonType": ["long", "int", "null"]},
                "created_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    OSM_NOTES: [
        IndexModel([("user_id", ASCENDING), ("created_at", ASCENDING)], name="ix_osm_notes_user"),
    ]
}
