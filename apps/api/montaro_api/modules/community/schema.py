"""Collections of the community module (issue #1334, ADR 0002).

There is no SQL to translate: the five collections are new. What a relational design would do
with foreign keys and `ON DELETE CASCADE` is done here by `service.delete_post` and `delete.py`;
the unique keys (one reaction per person and item, one follow, one save) are unique indexes.

- `community_posts`: one document per post. The counters (`reaction_counts`, `comment_count`) are
  kept on the post and changed atomically together with the reaction or comment they count.
  `county_id` and `activity_type` are copied from the referenced trail or activity when the post
  is created: they are what `for_you` and `nearby` match on. No coordinate is ever stored here.
- `community_comments`: a comment, or a reply to a comment (`parent_id`; one level only).
- `community_reactions`: one reaction of a person on a post or a comment.
- `community_follows`: `follower_id` follows `followee_id`.
- `community_saves`: a post kept by a person.
"""

from typing import Any

from pymongo import ASCENDING, DESCENDING, IndexModel

POSTS = "community_posts"
COMMENTS = "community_comments"
REACTIONS = "community_reactions"
FOLLOWS = "community_follows"
SAVES = "community_saves"

POST_TYPES = ("activity", "trail", "photo", "question", "conditions")
POST_VISIBILITIES = ("public", "followers", "group")
REF_KINDS = ("trail", "activity", "peak", "hut", "photo")
REACTION_KINDS = ("walk", "peak", "forest", "heart")
REACTION_TARGETS = ("post", "comment")
STATUSES = ("visible", "hidden")
ACTIVITY_TYPES = ("hiking", "mtb", "bicycle", "running", "ski_touring", "snowshoe", "via_ferrata")

MAX_POST_TEXT = 2000
# A post is a carousel of at most this many photos (#1345).
MAX_POST_PHOTOS = 10
PLACE_KINDS = ("trail", "peak", "hut")
MAX_COMMENT_TEXT = 1000
# The route of an activity post is shown only this long after the activity ended.
ROUTE_DELAY_HOURS = 24

_UUID = {"bsonType": "binData"}
_UUID_OR_NULL = {"bsonType": ["binData", "null"]}
_DATE = {"bsonType": "date"}
_COUNT = {"bsonType": ["int", "long"], "minimum": 0}

VALIDATORS: dict[str, Any] = {
    POSTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "author_id",
                "type",
                "text",
                "visibility",
                "status",
                "reaction_counts",
                "comment_count",
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "author_id": _UUID,
                "type": {"enum": list(POST_TYPES)},
                "text": {"bsonType": "string", "maxLength": MAX_POST_TEXT},
                "ref": {
                    "bsonType": ["object", "null"],
                    "required": ["kind", "id"],
                    "properties": {"kind": {"enum": list(REF_KINDS)}, "id": _UUID},
                },
                "visibility": {"enum": list(POST_VISIBILITIES)},
                "group_id": _UUID_OR_NULL,
                "county_id": _UUID_OR_NULL,
                "activity_type": {"enum": [*ACTIVITY_TYPES, None]},
                # The photos of the carousel, in order: ids in the `photos` collection (#1345).
                "photo_ids": {"bsonType": "array", "maxItems": MAX_POST_PHOTOS, "items": _UUID},
                "share": {
                    "bsonType": ["object", "null"],
                    "properties": {
                        "show_map": {"bsonType": "bool"},
                        "show_stats": {"bsonType": "bool"},
                        "show_photos": {"bsonType": "bool"},
                        "route": {"bsonType": ["array", "null"]},
                        "route_visible_at": {"bsonType": ["date", "null"]},
                        "stats": {"bsonType": ["object", "null"]},
                        "photo_ids": {"bsonType": "array", "items": _UUID},
                        "day": {"bsonType": ["string", "null"]},
                    },
                },
                "status": {"enum": list(STATUSES)},
                "reaction_counts": {
                    "bsonType": "object",
                    "properties": {kind: _COUNT for kind in REACTION_KINDS},
                },
                "comment_count": _COUNT,
                "created_at": _DATE,
                "updated_at": _DATE,
            },
        }
    },
    COMMENTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "post_id",
                "author_id",
                "text",
                "status",
                "reaction_counts",
                "created_at",
            ],
            "properties": {
                "_id": _UUID,
                "post_id": _UUID,
                "parent_id": _UUID_OR_NULL,
                "author_id": _UUID,
                "text": {"bsonType": "string", "minLength": 1, "maxLength": MAX_COMMENT_TEXT},
                "status": {"enum": list(STATUSES)},
                "reaction_counts": {
                    "bsonType": "object",
                    "properties": {kind: _COUNT for kind in REACTION_KINDS},
                },
                "created_at": _DATE,
            },
        }
    },
    REACTIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "target_type", "target_id", "user_id", "kind", "created_at"],
            "properties": {
                "_id": _UUID,
                "target_type": {"enum": list(REACTION_TARGETS)},
                "target_id": _UUID,
                "user_id": _UUID,
                "kind": {"enum": list(REACTION_KINDS)},
                "created_at": _DATE,
            },
        }
    },
    FOLLOWS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "follower_id", "followee_id", "created_at"],
            "properties": {
                "_id": _UUID,
                "follower_id": _UUID,
                "followee_id": _UUID,
                "created_at": _DATE,
            },
        }
    },
    SAVES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "post_id", "created_at"],
            "properties": {"_id": _UUID, "user_id": _UUID, "post_id": _UUID, "created_at": _DATE},
        }
    },
}

INDEXES: dict[str, list[IndexModel]] = {
    POSTS: [
        IndexModel([("created_at", DESCENDING), ("_id", DESCENDING)], name="ix_community_posts_recent"),
        IndexModel(
            [("author_id", ASCENDING), ("created_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_community_posts_author",
        ),
        IndexModel(
            [("county_id", ASCENDING), ("created_at", DESCENDING)],
            name="ix_community_posts_county",
            sparse=True,
        ),
        IndexModel(
            [("group_id", ASCENDING), ("created_at", DESCENDING)],
            name="ix_community_posts_group",
            sparse=True,
        ),
    ],
    COMMENTS: [
        IndexModel(
            [("post_id", ASCENDING), ("created_at", ASCENDING), ("_id", ASCENDING)],
            name="ix_community_comments_post",
        ),
        IndexModel([("parent_id", ASCENDING)], name="ix_community_comments_parent", sparse=True),
        IndexModel([("author_id", ASCENDING)], name="ix_community_comments_author"),
    ],
    REACTIONS: [
        IndexModel(
            [("target_type", ASCENDING), ("target_id", ASCENDING), ("user_id", ASCENDING)],
            name="uq_community_reactions",
            unique=True,
        ),
        IndexModel([("user_id", ASCENDING)], name="ix_community_reactions_user"),
    ],
    FOLLOWS: [
        IndexModel(
            [("follower_id", ASCENDING), ("followee_id", ASCENDING)],
            name="uq_community_follows",
            unique=True,
        ),
        IndexModel([("followee_id", ASCENDING)], name="ix_community_follows_followee"),
    ],
    SAVES: [
        IndexModel(
            [("user_id", ASCENDING), ("post_id", ASCENDING)], name="uq_community_saves", unique=True
        ),
        IndexModel(
            [("user_id", ASCENDING), ("created_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_community_saves_user",
        ),
        IndexModel([("post_id", ASCENDING)], name="ix_community_saves_post"),
    ],
}

# Blocks, mutes and rule acceptances (issue #1341) live in `safety_schema.py`.
from montaro_api.modules.community import safety_schema as _safety_schema  # noqa: E402

VALIDATORS.update(_safety_schema.VALIDATORS)
INDEXES.update(_safety_schema.INDEXES)

# The public profile (#1337) is declared in `profiles_schema.py`.
from montaro_api.modules.community import profiles_schema as _profiles_schema  # noqa: E402

VALIDATORS.update(_profiles_schema.PROFILE_VALIDATORS)
INDEXES.update(_profiles_schema.PROFILE_INDEXES)

# Messages and chats (#1339) are declared in `messages_schema.py`.
from montaro_api.modules.community import messages_schema as _messages_schema  # noqa: E402

VALIDATORS.update(_messages_schema.VALIDATORS)
INDEXES.update(_messages_schema.INDEXES)

# Clubs and their forum (#1338) are declared in `clubs_schema.py`.
from montaro_api.modules.community import clubs_schema as _clubs_schema  # noqa: E402

VALIDATORS.update(_clubs_schema.VALIDATORS)
INDEXES.update(_clubs_schema.INDEXES)
# Tour partners and "Thank you, hiker" (#1340) are declared in `partners_schema.py`.
from montaro_api.modules.community import partners_schema as _partners_schema  # noqa: E402

VALIDATORS.update(_partners_schema.VALIDATORS)
INDEXES.update(_partners_schema.INDEXES)

# The friends of the community (#1374).
from montaro_api.modules.community import friends_schema as _friends_schema  # noqa: E402

VALIDATORS.update(_friends_schema.VALIDATORS)
INDEXES.update(_friends_schema.INDEXES)
