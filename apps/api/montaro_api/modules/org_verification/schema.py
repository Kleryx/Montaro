"""Collection of organization verification requests (the SQL migration
`org_verification_0001` of issue #120).

The SQL table becomes the `org_requests` collection. The `CHECK` constraints on `org_type`,
`status` and the length of `message` become the `$jsonSchema` validator. "At most one pending
request per user" is a partial unique index on `user_id` where `status` is `pending`. The
foreign keys to users, areas and POIs are checked in the service and cleaned up by `delete.py`.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

ORG_REQUESTS = "org_requests"
ORG_TYPES = ("park_admin", "hut_keeper", "guide", "salvamont", "club")
STATUSES = ("pending", "approved", "rejected")
SCOPE_TYPES = ("area", "poi")
MAX_MESSAGE = 1000
MAX_NOTE = 1000
MAX_ORG_NAME = 200
MAX_PROOF_URL = 500

_UUID = {"bsonType": "binData"}
_NULLABLE_UUID = {"bsonType": ["binData", "null"]}
_NULLABLE_DATE = {"bsonType": ["date", "null"]}

VALIDATORS = {
    ORG_REQUESTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "org_type",
                "org_name",
                "scope_type",
                "scope_id",
                "proof_url",
                "message",
                "status",
                "decided_by",
                "decided_at",
                "note",
                "created_at",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "org_type": {"enum": list(ORG_TYPES)},
                "org_name": {"bsonType": "string", "minLength": 1, "maxLength": MAX_ORG_NAME},
                "scope_type": {"enum": [*SCOPE_TYPES, None]},
                "scope_id": _NULLABLE_UUID,
                "proof_url": {"bsonType": ["string", "null"], "maxLength": MAX_PROOF_URL},
                "message": {"bsonType": ["string", "null"], "maxLength": MAX_MESSAGE},
                "status": {"enum": list(STATUSES)},
                "decided_by": _NULLABLE_UUID,
                "decided_at": _NULLABLE_DATE,
                "note": {"bsonType": ["string", "null"], "maxLength": MAX_NOTE},
                "notified": {"bsonType": ["bool", "null"]},
                "created_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    ORG_REQUESTS: [
        IndexModel(
            [("user_id", ASCENDING)],
            name="uq_org_requests_one_pending",
            unique=True,
            partialFilterExpression={"status": "pending"},
        ),
        IndexModel(
            [("user_id", ASCENDING), ("created_at", DESCENDING)], name="ix_org_requests_user"
        ),
        IndexModel(
            [("status", ASCENDING), ("created_at", ASCENDING), ("_id", ASCENDING)],
            name="ix_org_requests_status_created",
        ),
        IndexModel([("created_at", ASCENDING), ("_id", ASCENDING)], name="ix_org_requests_created"),
    ]
}
