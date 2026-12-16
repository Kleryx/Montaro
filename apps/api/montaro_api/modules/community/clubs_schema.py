"""Collections of the clubs and their forum (issue #1338); merged into `schema.py`.

A club is a document of the `groups` collection with `kind: "club"` (the tours of #144 have no
`kind`), so that what #1334 and #1339 built on top of `groups`/`group_members` (posts with the
`group` visibility, the chat of a club, the mute of a club) keeps working without a copy of the
members. The club fields are `description`, `club_type` (`region`, `activity` or `private`),
`interest`, `county_id`, `rules` and `rules_updated_at`. The roles stored in `group_members` are
`organizer` (shown as admin), `guide` (moderator) and `member`.

- `community_club_topics`: a forum topic. `pinned` topics come first; `locked` topics take no new
  comments. `last_activity_at` orders the topics that are not pinned.
- `community_club_comments`: a comment of a topic (flat, no replies).
- `community_club_events`: an event of one club. It may point to a trail, to an approved event
  of `/events` and to a plan of its creator (the planner); it never stores a position.
- `community_club_event_rsvps`: one answer per person and event.
"""

from typing import Any

from pymongo import ASCENDING, DESCENDING, IndexModel

TOPICS = "community_club_topics"
TOPIC_COMMENTS = "community_club_comments"
CLUB_EVENTS = "community_club_events"
CLUB_EVENT_RSVPS = "community_club_event_rsvps"

CLUB_TYPES = ("region", "activity", "private")
INTERESTS = (
    "hiking",
    "trail_running",
    "families",
    "beginners",
    "photography",
    "mtb",
    "ski_touring",
    "other",
)
CLUB_ROLES = ("admin", "moderator", "member")
# Stored in `group_members.role`.
STORED_ROLE = {"admin": "organizer", "moderator": "guide", "member": "member"}
API_ROLE = {value: key for key, value in STORED_ROLE.items()}
EVENT_RSVPS = ("going", "maybe", "not_going")
STATUSES = ("visible", "hidden")

MAX_CLUB_MEMBERS = 2000
MAX_CLUB_NAME = 80
MAX_DESCRIPTION = 1000
MAX_RULES = 1500
MAX_TOPIC_TITLE = 120
MAX_TOPIC_TEXT = 4000
MAX_TOPIC_COMMENT = 1000
MAX_PINNED = 3
MAX_EVENT_TITLE = 120
MAX_EVENT_PLACE = 120
MAX_EVENT_DESCRIPTION = 1000
MAX_CLUBS_CREATED = 5

_UUID = {"bsonType": "binData"}
_UUID_OR_NULL = {"bsonType": ["binData", "null"]}
_DATE = {"bsonType": "date"}
_COUNT = {"bsonType": ["int", "long"], "minimum": 0}

VALIDATORS: dict[str, Any] = {
    TOPICS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id", "club_id", "author_id", "title", "text", "pinned", "locked", "status",
                "comment_count", "last_activity_at", "created_at", "updated_at",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "club_id": _UUID,
                "author_id": _UUID,
                "title": {"bsonType": "string", "minLength": 1, "maxLength": MAX_TOPIC_TITLE},
                "text": {"bsonType": "string", "maxLength": MAX_TOPIC_TEXT},
                "pinned": {"bsonType": "bool"},
                "locked": {"bsonType": "bool"},
                "status": {"enum": list(STATUSES)},
                "comment_count": _COUNT,
                "last_activity_at": _DATE,
                "created_at": _DATE,
                "updated_at": _DATE,
            },
        }
    },
    TOPIC_COMMENTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id", "topic_id", "club_id", "author_id", "text", "status", "created_at"
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "topic_id": _UUID,
                "club_id": _UUID,
                "author_id": _UUID,
                "text": {"bsonType": "string", "minLength": 1, "maxLength": MAX_TOPIC_COMMENT},
                "status": {"enum": list(STATUSES)},
                "created_at": _DATE,
            },
        }
    },
    CLUB_EVENTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id", "club_id", "created_by", "title", "starts_at", "place_name",
                "description", "trail_id", "event_id", "plan_id", "created_at",
            ],  # fmt: skip
            "properties": {
                "_id": _UUID,
                "club_id": _UUID,
                "created_by": _UUID,
                "title": {"bsonType": "string", "minLength": 1, "maxLength": MAX_EVENT_TITLE},
                "starts_at": _DATE,
                "place_name": {"bsonType": ["string", "null"], "maxLength": MAX_EVENT_PLACE},
                "description": {
                    "bsonType": ["string", "null"], "maxLength": MAX_EVENT_DESCRIPTION
                },
                "trail_id": _UUID_OR_NULL,
                "event_id": _UUID_OR_NULL,
                "plan_id": _UUID_OR_NULL,
                "created_at": _DATE,
            },
        }
    },
    CLUB_EVENT_RSVPS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "club_id", "event_id", "user_id", "status", "created_at"],
            "properties": {
                "_id": _UUID,
                "club_id": _UUID,
                "event_id": _UUID,
                "user_id": _UUID,
                "status": {"enum": list(EVENT_RSVPS)},
                "created_at": _DATE,
            },
        }
    },
}

INDEXES: dict[str, list[IndexModel]] = {
    TOPICS: [
        IndexModel(
            [("club_id", ASCENDING), ("pinned", DESCENDING), ("last_activity_at", DESCENDING)],
            name="ix_club_topics_club",
        ),
        IndexModel([("author_id", ASCENDING), ("created_at", DESCENDING)], name="ix_club_topics_author"),
    ],
    TOPIC_COMMENTS: [
        IndexModel([("topic_id", ASCENDING), ("created_at", ASCENDING)], name="ix_club_comments_topic"),
        IndexModel([("author_id", ASCENDING), ("created_at", DESCENDING)], name="ix_club_comments_author"),
    ],
    CLUB_EVENTS: [
        IndexModel([("club_id", ASCENDING), ("starts_at", ASCENDING)], name="ix_club_events_club"),
    ],
    CLUB_EVENT_RSVPS: [
        IndexModel(
            [("event_id", ASCENDING), ("user_id", ASCENDING)], name="uq_club_event_rsvps", unique=True
        ),
        IndexModel([("club_id", ASCENDING)], name="ix_club_event_rsvps_club"),
        IndexModel([("user_id", ASCENDING)], name="ix_club_event_rsvps_user"),
    ],
}

