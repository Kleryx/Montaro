"""Collections of the community safety features (issue #1341, ADR 0002); merged into
`schema.py`.

- `community_rule_acceptances`: the version of the community rules a person accepted, with the
  confirmation of the minimum age. `_id` is the user id, so there is one document per person.
- `community_blocks`: `blocker_id` blocked `blocked_id`. Blocking is private: the blocked person
  is never told.
- `community_mutes`: a person turned off notifications for one `post`, one `user` or one `club`
  (`scope`). Muting changes nothing about what the person sees.
"""

from typing import Any

from pymongo import ASCENDING, DESCENDING, IndexModel

RULE_ACCEPTANCES = "community_rule_acceptances"
BLOCKS = "community_blocks"
MUTES = "community_mutes"

MUTE_SCOPES = ("post", "user", "club")

_UUID = {"bsonType": "binData"}

VALIDATORS: dict[str, Any] = {
    RULE_ACCEPTANCES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "version", "age_confirmed", "accepted_at"],
            "properties": {
                "_id": _UUID,
                "version": {"bsonType": ["int", "long"], "minimum": 1},
                "age_confirmed": {"bsonType": "bool"},
                "accepted_at": {"bsonType": "date"},
            },
        }
    },
    BLOCKS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "blocker_id", "blocked_id", "created_at"],
            "properties": {
                "_id": _UUID,
                "blocker_id": _UUID,
                "blocked_id": _UUID,
                "created_at": {"bsonType": "date"},
            },
        }
    },
    MUTES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "scope", "target_id", "created_at"],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "scope": {"enum": list(MUTE_SCOPES)},
                "target_id": _UUID,
                "created_at": {"bsonType": "date"},
            },
        }
    },
}

INDEXES: dict[str, list[IndexModel]] = {
    BLOCKS: [
        IndexModel(
            [("blocker_id", ASCENDING), ("blocked_id", ASCENDING)],
            name="uq_community_blocks",
            unique=True,
        ),
        IndexModel([("blocked_id", ASCENDING)], name="ix_community_blocks_blocked"),
    ],
    MUTES: [
        IndexModel(
            [("user_id", ASCENDING), ("scope", ASCENDING), ("target_id", ASCENDING)],
            name="uq_community_mutes",
            unique=True,
        ),
        IndexModel(
            [("user_id", ASCENDING), ("created_at", DESCENDING)], name="ix_community_mutes_user"
        ),
    ],
}
