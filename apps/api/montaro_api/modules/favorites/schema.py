"""Favourite places (peaks, huts, springs...) of a user.

Favourite trails stay in `saved_trails`, which notifications and popularity already read; this
collection holds every other kind. One document per (user, place): a unique index.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

FAVORITE_PLACES = "favorite_places"

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    FAVORITE_PLACES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "poi_id", "saved_at"],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "poi_id": _UUID,
                "saved_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    FAVORITE_PLACES: [
        IndexModel(
            [("user_id", ASCENDING), ("poi_id", ASCENDING)],
            name="uq_favorite_places",
            unique=True,
        ),
        IndexModel(
            [("user_id", ASCENDING), ("saved_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_favorite_places_user_saved_at",
        ),
    ]
}
