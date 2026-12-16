"""Collections of live sharing (the SQL migration `live_share_0001` of issue #45, ADR 0002)."""

from pymongo import ASCENDING, IndexModel

LIVE_SHARES = "live_shares"
LIVE_POSITIONS = "live_positions"
# One fixed tracking link per person (#1289): `_id` is the user id; only the hash of the code is
# stored, with the random nonce the code is derived from (with the server key).
LIVE_LINKS = "live_links"
STATUSES = ("active", "ended", "expired")

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    LIVE_SHARES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "token_hash",
                "label",
                "plan_id",
                "created_at",
                "expires_at",
                "ended_at",
                "status",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "token_hash": _UUID,
                "label": {"bsonType": "string", "maxLength": 60},
                "plan_id": {"bsonType": ["binData", "null"]},
                "created_at": {"bsonType": "date"},
                "expires_at": {"bsonType": "date"},
                "ended_at": {"bsonType": ["date", "null"]},
                "status": {"enum": list(STATUSES)},
            },
        }
    },
    LIVE_POSITIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "share_id", "recorded_at", "geom", "accuracy_m", "battery_pct"],
            "properties": {
                "_id": _UUID,
                "share_id": _UUID,
                "recorded_at": {"bsonType": "date"},
                "geom": {"bsonType": "object", "required": ["type", "coordinates"]},
                "accuracy_m": {"bsonType": ["double", "int", "long"], "minimum": 0},
                "battery_pct": {"bsonType": ["int", "long", "null"], "minimum": 0, "maximum": 100},
            },
        }
    },
    LIVE_LINKS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "nonce", "code_hash", "created_at"],
            "properties": {
                "_id": _UUID,
                "nonce": {"bsonType": "binData"},
                "code_hash": {"bsonType": "binData"},
                "created_at": {"bsonType": "date"},
            },
        }
    },
}

INDEXES = {
    LIVE_SHARES: [
        IndexModel([("token_hash", ASCENDING)], name="uq_live_shares_token", unique=True),
        IndexModel([("user_id", ASCENDING), ("status", ASCENDING)], name="ix_live_shares_user"),
        IndexModel(
            [("status", ASCENDING), ("expires_at", ASCENDING)], name="ix_live_shares_expiry"
        ),
    ],
    LIVE_POSITIONS: [
        IndexModel(
            [("share_id", ASCENDING), ("recorded_at", ASCENDING)], name="ix_live_positions_share"
        )
    ],
    LIVE_LINKS: [IndexModel([("code_hash", ASCENDING)], name="uq_live_links_code", unique=True)],
}
