"""Collections of notifications (the SQL migration `notifications_0001` of issue #50, ADR 0002).

`notification_prefs` uses the user id as `_id` (the SQL primary key `user_id`)."""

from typing import Any

from pymongo import ASCENDING, IndexModel

DEVICES = "devices"
NOTIFICATION_PREFS = "notification_prefs"
NOTIFICATION_LOG = "notification_log"

PLATFORMS = ("ios", "android")
LOCALES = ("ro", "en")
CHANNELS = ("push", "email")
STATUSES = ("sent", "failed", "rate_limited")

_UUID = {"bsonType": "binData"}

VALIDATORS: dict[str, Any] = {
    DEVICES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "expo_push_token",
                "platform",
                "locale",
                "created_at",
                "last_seen_at",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "expo_push_token": {"bsonType": "string", "minLength": 1},
                "platform": {"enum": list(PLATFORMS)},
                "locale": {"enum": list(LOCALES)},
                "created_at": {"bsonType": "date"},
                "last_seen_at": {"bsonType": "date"},
            },
        }
    },
    NOTIFICATION_PREFS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "prefs"],
            "properties": {"_id": _UUID, "prefs": {"bsonType": "object"}},
        }
    },
    NOTIFICATION_LOG: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "kind", "channel", "sent_at", "status"],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "notification_id": _UUID,
                "kind": {"bsonType": "string"},
                "channel": {"enum": list(CHANNELS)},
                "sent_at": {"bsonType": "date"},
                "status": {"enum": list(STATUSES)},
                "token": {"bsonType": ["string", "null"]},
                "ticket_id": {"bsonType": ["string", "null"]},
                "error": {"bsonType": ["string", "null"]},
                "receipt_checked": {"bsonType": "bool"},
            },
        }
    },
}

INDEXES: dict[str, list[IndexModel]] = {
    DEVICES: [
        IndexModel([("expo_push_token", ASCENDING)], name="uq_devices_token", unique=True),
        IndexModel([("user_id", ASCENDING)], name="ix_devices_user"),
    ],
    NOTIFICATION_LOG: [
        IndexModel(
            [("user_id", ASCENDING), ("sent_at", ASCENDING)], name="ix_notification_log_user"
        ),
        IndexModel(
            [("channel", ASCENDING), ("status", ASCENDING), ("receipt_checked", ASCENDING)],
            name="ix_notification_log_receipts",
        ),
    ],
}
