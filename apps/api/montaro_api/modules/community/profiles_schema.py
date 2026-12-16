"""Collection of the public profile (issue #1337, ADR 0002).

There is no SQL to translate: the collection is new. Blocks are in `safety_schema.py` (#1341).

- `community_profiles`: one document per person (`_id` is the user id): a unique `handle` for the
  address `/community/u/<handle>`, a short `bio`, up to `MAX_REGIONS` preferred massifs, up to
  `MAX_SHOWCASE` achievements shown as the showcase, and the choices of what is public. Every
  `show_*` flag is off until the person turns it on, and `who_can_follow` can be `nobody`.
  The profile is reachable only while the person also agreed to be listed (`member_opt_ins`).
"""

from typing import Any

from pymongo import ASCENDING, IndexModel

PROFILES = "community_profiles"

MAX_BIO = 280
MAX_REGIONS = 5
MAX_SHOWCASE = 3
FOLLOW_POLICIES = ("everyone", "nobody")
# Who may send friend requests (#1374); a profile made before it counts as `everyone`.
FRIEND_POLICIES = ("everyone", "nobody")
SHOW_FLAGS = ("show_bio", "show_regions", "show_showcase", "show_recent_trips", "show_followers")

_UUID = {"bsonType": "binData"}

PROFILE_VALIDATORS: dict[str, Any] = {
    PROFILES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "handle",
                "bio",
                "region_ids",
                "showcase",
                "who_can_follow",
                *SHOW_FLAGS,
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "handle": {"bsonType": "string", "minLength": 2, "maxLength": 40},
                "bio": {"bsonType": "string", "maxLength": MAX_BIO},
                "region_ids": {"bsonType": "array", "maxItems": MAX_REGIONS, "items": _UUID},
                "showcase": {
                    "bsonType": "array",
                    "maxItems": MAX_SHOWCASE,
                    "items": {"bsonType": "string", "maxLength": 80},
                },
                "who_can_follow": {"enum": list(FOLLOW_POLICIES)},
                "who_can_friend": {"enum": list(FRIEND_POLICIES)},
                **{flag: {"bsonType": "bool"} for flag in SHOW_FLAGS},
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    },
}

PROFILE_INDEXES: dict[str, list[IndexModel]] = {
    PROFILES: [IndexModel([("handle", ASCENDING)], name="uq_community_profiles_handle", unique=True)],
}
