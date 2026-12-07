"""Collections of the alert notifications (the SQL migration `alert_notifications_0001` of
issue #116, ADR 0002).

- `alert_notifications`: one document per (alert, user). The SQL composite primary key becomes a
  unique index, and it is what keeps an updated alert, or two overlapping runs, from notifying
  the same user twice. `grouped` marks the alerts folded into the daily summary message. The
  `ON DELETE CASCADE` on users is `delete.py`.
- `alert_notification_state`: the single-row table becomes one document with `_id: "job"`.
"""

from pymongo import ASCENDING, IndexModel

ALERT_NOTIFICATIONS = "alert_notifications"
ALERT_NOTIFICATION_STATE = "alert_notification_state"
STATE_ID = "job"

_UUID = {"bsonType": "binData"}
_DATE = {"bsonType": "date"}

VALIDATORS = {
    ALERT_NOTIFICATIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "alert_id", "user_id", "notified_at", "grouped"],
            "properties": {
                "_id": _UUID,
                "alert_id": _UUID,
                "user_id": _UUID,
                "notified_at": _DATE,
                "grouped": {"bsonType": "bool"},
            },
        }
    },
    ALERT_NOTIFICATION_STATE: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "last_checked_at"],
            "properties": {
                "_id": {"enum": [STATE_ID]},
                "last_checked_at": _DATE,
            },
        }
    },
}

INDEXES = {
    ALERT_NOTIFICATIONS: [
        IndexModel(
            [("alert_id", ASCENDING), ("user_id", ASCENDING)],
            name="uq_alert_notifications",
            unique=True,
        ),
        IndexModel(
            [("user_id", ASCENDING), ("notified_at", ASCENDING)],
            name="ix_alert_notifications_user_notified_at",
        ),
    ]
}
