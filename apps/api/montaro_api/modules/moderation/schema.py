"""Collections of moderation (the SQL migration `moderation_0001` of issue #55, ADR 0002).

`flags` is unique on (target_type, target_id, user_id); `moderation_items` has one document per
target: it is opened by a flag or by content waiting for review, and reopened by a later flag."""

from typing import Any

from pymongo import ASCENDING, IndexModel

FLAGS = "flags"
MODERATION_ITEMS = "moderation_items"

TARGET_TYPES = ("review", "photo", "report", "hazard", "question", "answer", "marking_report", "post", "comment")
REASONS = ("spam", "offensive", "wrong_location", "personal_data", "dangerous_advice", "other")
ITEM_STATUSES = ("open", "resolved")
ACTIONS = ("approve", "hide", "delete", "warn")
WARNINGS = "moderation_warnings"

_UUID = {"bsonType": "binData"}

# `warn` (#1341) leaves the content as it is and records a warning for its author.
VALIDATORS: dict[str, Any] = {
    FLAGS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "target_type", "target_id", "user_id", "reason", "created_at"],
            "properties": {
                "_id": _UUID,
                "target_type": {"enum": list(TARGET_TYPES)},
                "target_id": _UUID,
                "user_id": _UUID,
                "reason": {"enum": list(REASONS)},
                "text": {"bsonType": ["string", "null"], "maxLength": 500},
                "created_at": {"bsonType": "date"},
            },
        }
    },
    WARNINGS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "target_type", "target_id", "created_at"],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "target_type": {"enum": list(TARGET_TYPES)},
                "target_id": _UUID,
                "note": {"bsonType": ["string", "null"], "maxLength": 500},
                "created_at": {"bsonType": "date"},
            },
        }
    },
    MODERATION_ITEMS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "target_type",
                "target_id",
                "status",
                "flags_count",
                "reasons",
                "auto_hidden",
                "created_at",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "target_type": {"enum": list(TARGET_TYPES)},
                "target_id": _UUID,
                "status": {"enum": list(ITEM_STATUSES)},
                "flags_count": {"bsonType": ["int", "long"], "minimum": 0},
                "reasons": {"bsonType": "array", "items": {"enum": list(REASONS)}},
                "auto_hidden": {"bsonType": "bool"},
                "created_at": {"bsonType": "date"},
                "resolved_at": {"bsonType": ["date", "null"]},
                "resolved_by": {"bsonType": ["binData", "null"]},
                "decision": {"enum": [*ACTIONS, "target_missing", None]},
                "note": {"bsonType": ["string", "null"], "maxLength": 500},
            },
        }
    },
}

INDEXES: dict[str, list[IndexModel]] = {
    WARNINGS: [
        IndexModel(
            [("user_id", ASCENDING), ("created_at", ASCENDING)], name="ix_moderation_warnings_user"
        )
    ],
    FLAGS: [
        IndexModel(
            [("target_type", ASCENDING), ("target_id", ASCENDING), ("user_id", ASCENDING)],
            name="uq_flags_target_user",
            unique=True,
        ),
        IndexModel([("user_id", ASCENDING)], name="ix_flags_user"),
    ],
    MODERATION_ITEMS: [
        IndexModel(
            [("target_type", ASCENDING), ("target_id", ASCENDING)],
            name="uq_moderation_items_target",
            unique=True,
        ),
        IndexModel(
            [("status", ASCENDING), ("target_type", ASCENDING), ("created_at", ASCENDING)],
            name="ix_moderation_items_queue",
        ),
    ],
}
