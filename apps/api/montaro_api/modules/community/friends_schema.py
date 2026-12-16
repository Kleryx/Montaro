"""Collection of the friends feature (issue #1374, ADR 0002); merged into `schema.py`.

There is no SQL to translate: the collection is new. The unique key of a pair is a unique index.

- `community_friendships`: one document per pair of people. `pair_key` is the two user ids
  sorted and joined, so a pair has one document whoever asked first; `user_ids` holds the same
  two ids for lookups by person. `status` is `pending` (waiting for `addressee_id`) or
  `accepted`. Declining, cancelling and removing delete the document; blocking deletes it too
  (`safety.block`).
"""

import uuid
from typing import Any

from pymongo import ASCENDING, DESCENDING, IndexModel

FRIENDSHIPS = "community_friendships"

FRIENDSHIP_STATUSES = ("pending", "accepted")
FRIEND_POLICIES = ("everyone", "nobody")
# Most requests a person can have waiting for an answer at once.
MAX_PENDING_SENT = 50

_UUID = {"bsonType": "binData"}
_DATE = {"bsonType": "date"}


def pair_key(a: uuid.UUID, b: uuid.UUID) -> str:
    """The same string for (a, b) and (b, a)."""
    low, high = sorted((str(a), str(b)))
    return f"{low}:{high}"


VALIDATORS: dict[str, Any] = {
    FRIENDSHIPS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "pair_key",
                "user_ids",
                "requester_id",
                "addressee_id",
                "status",
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "pair_key": {"bsonType": "string"},
                "user_ids": {"bsonType": "array", "minItems": 2, "maxItems": 2, "items": _UUID},
                "requester_id": _UUID,
                "addressee_id": _UUID,
                "status": {"enum": list(FRIENDSHIP_STATUSES)},
                "accepted_at": {"bsonType": ["date", "null"]},
                "created_at": _DATE,
                "updated_at": _DATE,
            },
        }
    }
}

INDEXES: dict[str, list[IndexModel]] = {
    FRIENDSHIPS: [
        IndexModel([("pair_key", ASCENDING)], name="uq_community_friendships_pair", unique=True),
        IndexModel(
            [("user_ids", ASCENDING), ("status", ASCENDING), ("accepted_at", DESCENDING)],
            name="ix_community_friendships_user",
        ),
        IndexModel(
            [("addressee_id", ASCENDING), ("status", ASCENDING), ("created_at", DESCENDING)],
            name="ix_community_friendships_addressee",
        ),
        IndexModel(
            [("requester_id", ASCENDING), ("status", ASCENDING), ("created_at", DESCENDING)],
            name="ix_community_friendships_requester",
        ),
    ]
}
