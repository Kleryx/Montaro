"""Collection of saved trails (the SQL migration `saved_trails_0001` of issue #81).

One document per (user, trail): the SQL composite primary key becomes a unique index. The
`ON DELETE CASCADE` on users is `delete.py`; trails are retired, not deleted, and a saved trail
whose document is gone is left out of the responses.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

SAVED_TRAILS = "saved_trails"

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    SAVED_TRAILS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "trail_id", "saved_at"],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "trail_id": _UUID,
                "saved_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    SAVED_TRAILS: [
        IndexModel(
            [("user_id", ASCENDING), ("trail_id", ASCENDING)],
            name="uq_saved_trails",
            unique=True,
        ),
        IndexModel(
            [("user_id", ASCENDING), ("saved_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_saved_trails_user_saved_at",
        ),
        IndexModel([("trail_id", ASCENDING)], name="ix_saved_trails_trail"),
    ]
}
