"""Collection of retired-trail notifications (the SQL migration `retired_notifications_0001`
of issue #109).

One document per (trail, user): the SQL composite primary key becomes a unique index, and it is
what keeps a repeated job run from notifying the same user twice. The `ON DELETE CASCADE` on
users is `delete.py`.
"""

from pymongo import ASCENDING, IndexModel

RETIRED_NOTIFICATIONS = "retired_notifications"

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    RETIRED_NOTIFICATIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "trail_id", "user_id", "notified_at"],
            "properties": {
                "_id": _UUID,
                "trail_id": _UUID,
                "user_id": _UUID,
                "notified_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    RETIRED_NOTIFICATIONS: [
        IndexModel(
            [("trail_id", ASCENDING), ("user_id", ASCENDING)],
            name="uq_retired_notifications",
            unique=True,
        ),
        IndexModel([("user_id", ASCENDING)], name="ix_retired_notifications_user"),
    ]
}
