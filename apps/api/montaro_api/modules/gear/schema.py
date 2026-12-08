"""Collections of the gear module (new in issue #138, no SQL ancestor).

`gear_lists`: a packing list. Its items (at most 200) are embedded as an ordered array, so
replacing the list is one atomic update. `gear_inventory`: the gear a user owns (at most 500).
`user_id -> users ON DELETE CASCADE` is `delete.py`. Neither collection is read by place.

`gear_expiry_notifications` (issue #205, the `gear_lists_0002` table translated to MongoDB): one
document per e-mailed (item, threshold, expiry date). The unique index replaces the SQL unique
key, so a threshold is notified once per expiry date; a new date starts over.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

GEAR_LISTS = "gear_lists"
GEAR_INVENTORY = "gear_inventory"
GEAR_EXPIRY_NOTIFICATIONS = "gear_expiry_notifications"
EXPIRY_THRESHOLDS = ("30d", "expired")
INVENTORY_CATEGORIES = ("clothing", "shelter", "navigation", "safety", "food_water", "other")

_UUID = {"bsonType": "binData"}
_UUID_OR_NULL = {"bsonType": ["binData", "null"]}

VALIDATORS = {
    GEAR_LISTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "name",
                "trail_id",
                "plan_id",
                "items",
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "name": {"bsonType": "string", "minLength": 1, "maxLength": 80},
                "trail_id": _UUID_OR_NULL,
                "plan_id": _UUID_OR_NULL,
                "items": {
                    "bsonType": "array",
                    "maxItems": 200,
                    "items": {
                        "bsonType": "object",
                        "required": ["id", "name", "checked", "inventory_item_id", "weight_g"],
                        "properties": {
                            "id": _UUID,
                            "name": {"bsonType": "string", "minLength": 1, "maxLength": 80},
                            "checked": {"bsonType": "bool"},
                            "inventory_item_id": _UUID_OR_NULL,
                            "weight_g": {"bsonType": ["int", "long", "null"]},
                        },
                    },
                },
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    },
    GEAR_INVENTORY: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "name",
                "category",
                "weight_g",
                "notes",
                "expires_on",
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "name": {"bsonType": "string", "minLength": 1, "maxLength": 80},
                "category": {"enum": list(INVENTORY_CATEGORIES)},
                "weight_g": {"bsonType": ["int", "long", "null"], "minimum": 0},
                "notes": {"bsonType": "string", "maxLength": 500},
                "expires_on": {"bsonType": ["string", "null"]},
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    },
    GEAR_EXPIRY_NOTIFICATIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "item_id", "threshold", "expires_on", "notified_at"],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "item_id": _UUID,
                "threshold": {"enum": list(EXPIRY_THRESHOLDS)},
                "expires_on": {"bsonType": "string"},
                "notified_at": {"bsonType": "date"},
            },
        }
    },
}

INDEXES = {
    GEAR_LISTS: [
        IndexModel(
            [("user_id", ASCENDING), ("created_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_gear_lists_user_created_at",
        ),
    ],
    GEAR_INVENTORY: [
        IndexModel(
            [("user_id", ASCENDING), ("created_at", ASCENDING), ("_id", ASCENDING)],
            name="ix_gear_inventory_user_created_at",
        ),
        IndexModel([("expires_on", ASCENDING)], name="ix_gear_inventory_expires_on"),
    ],
    GEAR_EXPIRY_NOTIFICATIONS: [
        IndexModel(
            [("item_id", ASCENDING), ("threshold", ASCENDING), ("expires_on", ASCENDING)],
            name="ux_gear_expiry_notifications_item_threshold",
            unique=True,
        ),
        IndexModel(
            [("user_id", ASCENDING), ("notified_at", DESCENDING)],
            name="ix_gear_expiry_notifications_user_notified_at",
        ),
    ],
}
