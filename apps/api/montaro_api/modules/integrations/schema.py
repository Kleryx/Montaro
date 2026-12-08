"""Collections of the integrations module (the SQL migration `integrations_0001` of issue #184).

SQL -> MongoDB: `integration_connections(id, user_id, provider, ...)` with `UNIQUE (user_id,
provider)` and `integration_imports(provider, external_id, ...)` with `UNIQUE (provider,
external_id)` become two collections with the same unique indexes. `user_id -> users ON DELETE
CASCADE` is `delete.py`. `integration_imports.user_id` is added so an account deletion can remove
a user's import records; `activity_id` has no foreign key (a deleted activity is not re-imported).
Tokens are stored only as Fernet ciphertext (`*_token_enc`).
"""

from pymongo import ASCENDING, IndexModel

INTEGRATION_CONNECTIONS = "integration_connections"
INTEGRATION_IMPORTS = "integration_imports"

PROVIDERS = ("strava", "garmin", "suunto", "coros", "polar", "wahoo")
STATUSES = ("active", "error", "revoked")

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    INTEGRATION_CONNECTIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "provider",
                "external_user_id",
                "scopes",
                "access_token_enc",
                "refresh_token_enc",
                "expires_at",
                "status",
                "last_sync_at",
                "last_error",
                "created_at",
            ],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "provider": {"enum": list(PROVIDERS)},
                "external_user_id": {"bsonType": "string"},
                "scopes": {"bsonType": "array", "items": {"bsonType": "string"}},
                "access_token_enc": {"bsonType": "string"},
                "refresh_token_enc": {"bsonType": ["string", "null"]},
                "expires_at": {"bsonType": ["date", "null"]},
                "status": {"enum": list(STATUSES)},
                "last_sync_at": {"bsonType": ["date", "null"]},
                "last_error": {"bsonType": ["string", "null"]},
                "created_at": {"bsonType": "date"},
            },
        }
    },
    INTEGRATION_IMPORTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "provider", "external_id", "activity_id", "imported_at"],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "provider": {"enum": list(PROVIDERS)},
                "external_id": {"bsonType": "string"},
                "activity_id": _UUID,
                "imported_at": {"bsonType": "date"},
            },
        }
    },
}

INDEXES = {
    INTEGRATION_CONNECTIONS: [
        IndexModel(
            [("user_id", ASCENDING), ("provider", ASCENDING)],
            name="ux_integration_connections_user_provider",
            unique=True,
        ),
        IndexModel(
            [("provider", ASCENDING), ("external_user_id", ASCENDING)],
            name="ix_integration_connections_provider_external",
        ),
    ],
    INTEGRATION_IMPORTS: [
        IndexModel(
            [("provider", ASCENDING), ("external_id", ASCENDING)],
            name="ux_integration_imports_provider_external",
            unique=True,
        ),
        IndexModel([("user_id", ASCENDING)], name="ix_integration_imports_user"),
    ],
}
