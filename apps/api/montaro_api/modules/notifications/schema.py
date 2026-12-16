"""Collections of notifications (the SQL migration `notifications_0001` of issue #50, ADR 0002).

`notification_prefs` uses the user id as `_id` (the SQL primary key `user_id`)."""

from typing import Any

from datetime import timedelta

from pymongo import ASCENDING, DESCENDING, IndexModel

DEVICES = "devices"
NOTIFICATION_PREFS = "notification_prefs"
NOTIFICATION_LOG = "notification_log"
INBOX = "inbox"
INBOX_KEEP = timedelta(days=90)
CATEGORIES = ("achievements", "messages", "community", "alerts", "plans", "system")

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
    INBOX: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "notification_id",
                "kind",
                "category",
                "title",
                "body",
                "url",
                "created_at",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "notification_id": _UUID,
                "kind": {"bsonType": "string"},
                "category": {"enum": list(CATEGORIES)},
                "title": {"bsonType": "object"},
                "body": {"bsonType": "object"},
                "url": {"bsonType": "string"},
                "group_key": {"bsonType": ["string", "null"]},
                "count": {"bsonType": "int", "minimum": 1},
                "created_at": {"bsonType": "date"},
                "read_at": {"bsonType": ["date", "null"]},
            },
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
    INBOX: [
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="ix_inbox_user"),
        IndexModel(
            [("user_id", ASCENDING), ("group_key", ASCENDING), ("read_at", ASCENDING)],
            name="ix_inbox_group",
        ),
        IndexModel(
            [("created_at", ASCENDING)],
            name="ttl_inbox_created_at",
            expireAfterSeconds=int(INBOX_KEEP.total_seconds()),
        ),
    ],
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
