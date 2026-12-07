"""Collection of trip plans (the SQL migration `trip_plans_0001` of issue #137, ADR 0002).

SQL -> MongoDB: the table `trip_plans` becomes one collection; `contact jsonb` is embedded;
`user_id -> users ON DELETE CASCADE` is `delete.py`; the status CHECK is an `enum` in the
validator. The public confirm/decline token is stored only as a SHA-256 hash.
"""

from pymongo import ASCENDING, IndexModel

TRIP_PLANS = "trip_plans"
STATUSES = (
    "pending_contact_confirmation",
    "active",
    "contact_declined",
    "completed",
    "cancelled",
    "overdue_notified",
)

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    TRIP_PLANS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "plan_id",
                "trail_id",
                "start_at",
                "expected_return_at",
                "contact",
                "notes",
                "status",
                "token_hash",
                "reminder_sent_at",
                "overdue_notified_at",
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "plan_id": {"bsonType": ["binData", "null"]},
                "trail_id": {"bsonType": ["binData", "null"]},
                "start_at": {"bsonType": "date"},
                "expected_return_at": {"bsonType": "date"},
                "contact": {
                    "bsonType": "object",
                    "required": ["name", "email"],
                    "properties": {
                        "name": {"bsonType": "string", "minLength": 1, "maxLength": 80},
                        "email": {"bsonType": "string"},
                    },
                },
                "notes": {"bsonType": "string", "maxLength": 500},
                "status": {"enum": list(STATUSES)},
                "token_hash": _UUID,
                "live_share_token": {"bsonType": ["string", "null"]},
                "reminder_sent_at": {"bsonType": ["date", "null"]},
                "overdue_notified_at": {"bsonType": ["date", "null"]},
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    TRIP_PLANS: [
        IndexModel([("token_hash", ASCENDING)], name="uq_trip_plans_token", unique=True),
        IndexModel([("user_id", ASCENDING), ("created_at", ASCENDING)], name="ix_trip_plans_user"),
        IndexModel(
            [("status", ASCENDING), ("expected_return_at", ASCENDING)],
            name="ix_trip_plans_due",
        ),
    ]
}
