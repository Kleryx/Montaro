"""Collection of the oauth module (the SQL migration `oauth_0001` of issue #83, ADR 0002).

`oauth_identities(user_id → users cascade, provider, subject, email, created_at)`, unique on
`(provider, subject)`. The cascade is `delete.py`.
"""

from pymongo import ASCENDING, IndexModel

OAUTH_IDENTITIES = "oauth_identities"
PROVIDERS = ("google", "apple")

VALIDATORS = {
    OAUTH_IDENTITIES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "provider", "subject", "email", "created_at"],
            "properties": {
                "_id": {"bsonType": "binData"},
                "user_id": {"bsonType": "binData"},
                "provider": {"enum": list(PROVIDERS)},
                "subject": {"bsonType": "string", "minLength": 1},
                "email": {"bsonType": ["string", "null"]},
                # Apple only: the refresh token, Fernet-encrypted (needed to revoke it on deletion).
                "refresh_token_enc": {"bsonType": ["string", "null"]},
                "created_at": {"bsonType": "date"},
            },
        }
    },
}

INDEXES = {
    OAUTH_IDENTITIES: [
        IndexModel(
            [("provider", ASCENDING), ("subject", ASCENDING)],
            name="uq_oauth_identities_subject",
            unique=True,
        ),
        IndexModel([("user_id", ASCENDING)], name="ix_oauth_identities_user_id"),
    ],
}
