"""Collection of the achievements module (new in #979; there is no SQL original).

SQL -> MongoDB: what would have been a table `user_achievements(user_id, achievement_id,
unlocked_at)` with a unique key is the collection `user_achievements` with a `$jsonSchema`
validator and a unique index on `(user_id, achievement_id)`. Only the unlocked achievements are
stored; progress is computed on read from the user's own activities and reached peaks. An
unlocked achievement stays unlocked. Account deletion removes the documents (`delete.py`).
"""

from pymongo import ASCENDING, IndexModel

USER_ACHIEVEMENTS = "user_achievements"

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    USER_ACHIEVEMENTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "achievement_id", "unlocked_at"],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "achievement_id": {"bsonType": "string", "minLength": 1, "maxLength": 80},
                "unlocked_at": {"bsonType": "date"},
            },
        }
    },
}

INDEXES = {
    USER_ACHIEVEMENTS: [
        IndexModel(
            [("user_id", ASCENDING), ("achievement_id", ASCENDING)],
            name="uq_user_achievements",
            unique=True,
        ),
    ],
}
