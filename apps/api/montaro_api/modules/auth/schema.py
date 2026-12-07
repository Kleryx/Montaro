"""Collections of the auth module (the SQL migration `auth_0001` of issue #40, ADR 0002).

`terms_version` and `terms_accepted_at` are written on `users` documents; the base validator of
`users` allows extra fields, so they need no schema change. The same holds for the fields of
two-step verification (`auth_0002` of issue #114): `totp_secret_encrypted` and `totp_enabled_at`.
"""

from pymongo import ASCENDING, IndexModel

SESSIONS = "sessions"
EMAIL_TOKENS = "email_tokens"
RECOVERY_CODES = "recovery_codes"
TOKEN_PURPOSES = ("verify_email", "reset_password", "change_email")

_DATE = {"bsonType": "date"}
_NULLABLE_DATE = {"bsonType": ["date", "null"]}

VALIDATORS = {
    SESSIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "token_hash",
                "created_at",
                "last_seen_at",
                "expires_at",
                "revoked_at",
            ],  # fmt: skip
            "properties": {
                "_id": {"bsonType": "binData"},
                "user_id": {"bsonType": "binData"},
                "token_hash": {"bsonType": "binData"},
                "created_at": _DATE,
                "last_seen_at": _DATE,
                "expires_at": _DATE,
                "user_agent": {"bsonType": ["string", "null"], "maxLength": 200},
                "ip_prefix": {"bsonType": ["string", "null"]},
                "revoked_at": _NULLABLE_DATE,
            },
        }
    },
    EMAIL_TOKENS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "purpose", "token_hash", "expires_at", "used_at"],
            "properties": {
                "_id": {"bsonType": "binData"},
                "user_id": {"bsonType": "binData"},
                "purpose": {"enum": list(TOKEN_PURPOSES)},
                "token_hash": {"bsonType": "binData"},
                "new_email": {"bsonType": ["string", "null"]},
                "expires_at": _DATE,
                "used_at": _NULLABLE_DATE,
            },
        }
    },
    RECOVERY_CODES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "code_hash", "used_at", "created_at"],
            "properties": {
                "_id": {"bsonType": "binData"},
                "user_id": {"bsonType": "binData"},
                "code_hash": {"bsonType": "binData"},
                "used_at": _NULLABLE_DATE,
                "created_at": _DATE,
            },
        }
    },
}

INDEXES = {
    SESSIONS: [
        IndexModel([("token_hash", ASCENDING)], name="uq_sessions_token_hash", unique=True),
        IndexModel([("user_id", ASCENDING)], name="ix_sessions_user_id"),
    ],
    EMAIL_TOKENS: [
        IndexModel([("token_hash", ASCENDING)], name="uq_email_tokens_token_hash", unique=True),
        IndexModel([("user_id", ASCENDING), ("purpose", ASCENDING)], name="ix_email_tokens_user"),
    ],
    RECOVERY_CODES: [
        IndexModel(
            [("user_id", ASCENDING), ("code_hash", ASCENDING)],
            name="uq_recovery_codes_user_code",
            unique=True,
        ),
    ],
}
