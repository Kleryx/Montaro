"""Collections of the tour partners and the "Thank you, hiker" features (issue #1340, ADR 0002).

There is no SQL to translate: the collections are new. Foreign keys and `ON DELETE CASCADE` are
done in `partners.py` and `partners_delete.py`; the unique keys are unique indexes.

- `community_tour_posts`: a "looking for tour partners" post: a trail, a day, the wanted level,
  the number of free places and the meeting place (shown only to the accepted people).
  `accepted_count` is changed atomically together with the request it counts.
- `community_tour_requests`: a request to join a tour; the author accepts or declines it.
- `community_tour_journal`: the shared journal of a tour: notes and photos of the author and of
  the accepted people, only while the author turned the journal on.
- `community_thanks`: one "Thank you, hiker" of a person for one existing trail report. Only
  counts are ever shown, never a ranking.
- `community_thanks_settings`: whether a person shows the number of thanks on their profile
  (off until they turn it on).
"""

from typing import Any

from pymongo import ASCENDING, DESCENDING, IndexModel

TOUR_POSTS = "community_tour_posts"
TOUR_REQUESTS = "community_tour_requests"
TOUR_JOURNAL = "community_tour_journal"
THANKS = "community_thanks"
THANKS_SETTINGS = "community_thanks_settings"

TOUR_LEVELS = ("easy", "moderate", "demanding")
TOUR_VISIBILITIES = ("public", "followers")
TOUR_STATUSES = ("open", "closed", "cancelled")
MODERATION_STATUSES = ("visible", "hidden")
REQUEST_STATUSES = ("pending", "accepted", "declined", "withdrawn")
# What a "Thank you, hiker" can be given for: a trail condition report or a marking report.
REPORT_KINDS = ("trail", "marking")

MAX_TOUR_TEXT = 1000
MAX_MEETING_PLACE = 200
MAX_REQUEST_MESSAGE = 300
MAX_NOTE_TEXT = 1000
MAX_ENTRY_PHOTOS = 4
MAX_SPOTS = 9
# A tour can be announced at most this many days ahead.
MAX_DAYS_AHEAD = 365

_UUID = {"bsonType": "binData"}
_DATE = {"bsonType": "date"}

VALIDATORS: dict[str, Any] = {
    TOUR_POSTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "author_id",
                "trail_id",
                "day",
                "level",
                "spots",
                "accepted_count",
                "text",
                "visibility",
                "status",
                "moderation_status",
                "journal_enabled",
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "author_id": _UUID,
                "trail_id": _UUID,
                "county_id": {"bsonType": ["binData", "null"]},
                # MongoDB has no date-only type: midnight UTC of the day of the tour.
                "day": _DATE,
                "level": {"enum": list(TOUR_LEVELS)},
                "spots": {"bsonType": ["int", "long"], "minimum": 1, "maximum": MAX_SPOTS},
                "accepted_count": {"bsonType": ["int", "long"], "minimum": 0},
                "text": {"bsonType": "string", "maxLength": MAX_TOUR_TEXT},
                "meeting_place": {"bsonType": ["string", "null"], "maxLength": MAX_MEETING_PLACE},
                "visibility": {"enum": list(TOUR_VISIBILITIES)},
                "status": {"enum": list(TOUR_STATUSES)},
                "moderation_status": {"enum": list(MODERATION_STATUSES)},
                "journal_enabled": {"bsonType": "bool"},
                "created_at": _DATE,
                "updated_at": _DATE,
            },
        }
    },
    TOUR_REQUESTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "tour_id", "user_id", "status", "created_at", "updated_at"],
            "properties": {
                "_id": _UUID,
                "tour_id": _UUID,
                "user_id": _UUID,
                "message": {"bsonType": ["string", "null"], "maxLength": MAX_REQUEST_MESSAGE},
                "status": {"enum": list(REQUEST_STATUSES)},
                "created_at": _DATE,
                "updated_at": _DATE,
            },
        }
    },
    TOUR_JOURNAL: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "tour_id", "author_id", "text", "photo_ids", "created_at"],
            "properties": {
                "_id": _UUID,
                "tour_id": _UUID,
                "author_id": _UUID,
                "text": {"bsonType": "string", "maxLength": MAX_NOTE_TEXT},
                "photo_ids": {"bsonType": "array", "maxItems": MAX_ENTRY_PHOTOS, "items": _UUID},
                "created_at": _DATE,
            },
        }
    },
    THANKS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "report_id", "report_kind", "from_user_id", "to_user_id", "created_at"],
            "properties": {
                "_id": _UUID,
                "report_id": _UUID,
                "report_kind": {"enum": list(REPORT_KINDS)},
                "from_user_id": _UUID,
                "to_user_id": _UUID,
                "created_at": _DATE,
            },
        }
    },
    THANKS_SETTINGS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "show_on_profile", "updated_at"],
            "properties": {
                "_id": _UUID,
                "show_on_profile": {"bsonType": "bool"},
                "updated_at": _DATE,
            },
        }
    },
}

INDEXES: dict[str, list[IndexModel]] = {
    TOUR_POSTS: [
        IndexModel(
            [("moderation_status", ASCENDING), ("day", ASCENDING), ("_id", ASCENDING)],
            name="ix_community_tour_posts_day",
        ),
        IndexModel(
            [("author_id", ASCENDING), ("created_at", DESCENDING)],
            name="ix_community_tour_posts_author",
        ),
        IndexModel([("trail_id", ASCENDING), ("day", ASCENDING)], name="ix_community_tour_posts_trail"),
    ],
    TOUR_REQUESTS: [
        IndexModel(
            [("tour_id", ASCENDING), ("user_id", ASCENDING)],
            name="uq_community_tour_requests",
            unique=True,
        ),
        IndexModel(
            [("user_id", ASCENDING), ("created_at", DESCENDING)],
            name="ix_community_tour_requests_user",
        ),
    ],
    TOUR_JOURNAL: [
        IndexModel(
            [("tour_id", ASCENDING), ("created_at", ASCENDING), ("_id", ASCENDING)],
            name="ix_community_tour_journal_tour",
        ),
        IndexModel([("author_id", ASCENDING)], name="ix_community_tour_journal_author"),
    ],
    THANKS: [
        IndexModel(
            [("report_id", ASCENDING), ("from_user_id", ASCENDING)],
            name="uq_community_thanks",
            unique=True,
        ),
        IndexModel([("to_user_id", ASCENDING)], name="ix_community_thanks_to"),
        IndexModel(
            [("from_user_id", ASCENDING), ("created_at", DESCENDING)],
            name="ix_community_thanks_from",
        ),
    ],
}
