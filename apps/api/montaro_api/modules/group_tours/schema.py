"""Collections of guided tours (issues #1040 and #1244, ADR 0002).

Besides the private groups of `modules/groups` (by invitation, which stay as they are), an
organizer can publish a tour that anyone signed in can join while there are free seats. Four
collections: `group_tours`, `group_tour_participants`, `group_tour_messages` (the chat of a tour)
and `group_tour_reports` (reports of a tour or of a message, for moderators).

`group_tours.participant_count` is a counter changed with a conditional atomic update, so that the
number of seats holds when several people join at once. The unique key `(tour_id, user_id)` makes a
second join of the same person impossible. Nothing here stores a position of a participant: the
meeting point is a place the organizer typed in, a plain `lon`/`lat` read together with its tour.

Guided tours (#1244): only a guide whose application was approved and verified (`guide_applications`)
creates tours, and a person asks for a seat: the participant row starts `pending`, the guide
confirms (the seat counter grows, in one conditional update) or declines. Rows written before
#1244 have no `status` and count as confirmed. The price is only shown: Muntaro does not charge.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

GROUP_TOURS = "group_tours"
GROUP_TOUR_PARTICIPANTS = "group_tour_participants"
GROUP_TOUR_MESSAGES = "group_tour_messages"
GROUP_TOUR_REPORTS = "group_tour_reports"

# The difficulty is what the organizer declares; it is not a statement that a tour is safe.
DIFFICULTIES = ("easy", "moderate", "demanding")
# The level a participant declares for themselves when joining.
LEVELS = ("beginner", "intermediate", "experienced")
# `draft` is seen only by the organizer; `published` by everyone signed in; `cancelled` stays
# readable by its organizer and participants; `hidden` is set by moderation.
STATUSES = ("draft", "published", "cancelled", "hidden")
# `pending` is a request the guide has not answered; only `confirmed` takes a seat and sees the chat.
SEAT_STATUSES = ("pending", "confirmed", "declined")
LANGUAGES = ("ro", "en", "hu", "de", "fr", "it", "es")
MAX_INCLUDED = 1000
MESSAGE_STATUSES = ("visible", "hidden")
TARGET_TYPES = ("tour", "message")
REASONS = ("spam", "offensive", "dangerous", "personal_data", "other")

MIN_SEATS = 2
MAX_SEATS = 50
MAX_MESSAGE = 1000
# A tour or a message reported by this many different people is hidden until a moderator looks.
AUTO_HIDE_AT = 3

_UUID = {"bsonType": "binData"}
_NUMBER = {"bsonType": ["double", "int", "long"]}

VALIDATORS = {
    GROUP_TOURS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "organizer_id",
                "title",
                "trail_id",
                "start_at",
                "meeting_point",
                "difficulty",
                "capacity",
                "participant_count",
                "cost",
                "gear",
                "description",
                "status",
                "report_count",
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "organizer_id": _UUID,
                "title": {"bsonType": "string", "minLength": 1, "maxLength": 100},
                "trail_id": {"bsonType": ["binData", "null"]},
                "start_at": {"bsonType": "date"},
                "meeting_point": {
                    "bsonType": "object",
                    "required": ["lon", "lat", "label"],
                    "properties": {
                        "lon": _NUMBER,
                        "lat": _NUMBER,
                        "label": {"bsonType": ["string", "null"], "maxLength": 120},
                    },
                },
                "difficulty": {"enum": list(DIFFICULTIES)},
                "capacity": {"bsonType": ["int", "long"], "minimum": MIN_SEATS, "maximum": MAX_SEATS},
                "participant_count": {"bsonType": ["int", "long"], "minimum": 0},
                "cost": {
                    "bsonType": ["object", "null"],
                    "required": ["amount", "currency"],
                    "properties": {
                        "amount": _NUMBER,
                        "currency": {"enum": ["RON", "EUR"]},
                    },
                },
                "gear": {"bsonType": ["string", "null"], "maxLength": 1000},
                "included": {"bsonType": ["string", "null"], "maxLength": MAX_INCLUDED},
                "required_level": {"enum": [*LEVELS, None]},
                "language": {"enum": [*LANGUAGES, None]},
                "plan_id": {"bsonType": ["binData", "null"]},
                "area_ids": {"bsonType": "array", "items": _UUID},
                "description": {"bsonType": ["string", "null"], "maxLength": 2000},
                "status": {"enum": list(STATUSES)},
                "report_count": {"bsonType": ["int", "long"], "minimum": 0},
                "published_at": {"bsonType": ["date", "null"]},
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    },
    GROUP_TOUR_PARTICIPANTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "tour_id", "user_id", "level", "joined_at"],
            "properties": {
                "_id": _UUID,
                "tour_id": _UUID,
                "user_id": _UUID,
                "level": {"enum": list(LEVELS)},
                "status": {"enum": list(SEAT_STATUSES)},
                "joined_at": {"bsonType": "date"},
                "decided_at": {"bsonType": ["date", "null"]},
            },
        }
    },
    GROUP_TOUR_MESSAGES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "tour_id", "user_id", "text", "status", "report_count", "created_at"],
            "properties": {
                "_id": _UUID,
                "tour_id": _UUID,
                "user_id": _UUID,
                "text": {"bsonType": "string", "minLength": 1, "maxLength": MAX_MESSAGE},
                "status": {"enum": list(MESSAGE_STATUSES)},
                "report_count": {"bsonType": ["int", "long"], "minimum": 0},
                "created_at": {"bsonType": "date"},
            },
        }
    },
    GROUP_TOUR_REPORTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "target_type", "target_id", "tour_id", "user_id", "reason", "created_at"],
            "properties": {
                "_id": _UUID,
                "target_type": {"enum": list(TARGET_TYPES)},
                "target_id": _UUID,
                "tour_id": _UUID,
                "user_id": _UUID,
                "reason": {"enum": list(REASONS)},
                "text": {"bsonType": ["string", "null"], "maxLength": 500},
                "created_at": {"bsonType": "date"},
            },
        }
    },
}

INDEXES = {
    GROUP_TOURS: [
        IndexModel([("status", ASCENDING), ("start_at", ASCENDING)], name="ix_group_tours_listing"),
        IndexModel([("organizer_id", ASCENDING)], name="ix_group_tours_organizer"),
        IndexModel([("area_ids", ASCENDING)], name="ix_group_tours_areas"),
    ],
    GROUP_TOUR_PARTICIPANTS: [
        IndexModel(
            [("tour_id", ASCENDING), ("user_id", ASCENDING)],
            name="uq_group_tour_participants",
            unique=True,
        ),
        IndexModel([("user_id", ASCENDING)], name="ix_group_tour_participants_user"),
        IndexModel([("tour_id", ASCENDING), ("status", ASCENDING)], name="ix_group_tour_participants_status"),
    ],
    GROUP_TOUR_MESSAGES: [
        IndexModel([("tour_id", ASCENDING), ("created_at", DESCENDING)], name="ix_group_tour_messages")
    ],
    GROUP_TOUR_REPORTS: [
        IndexModel(
            [("target_type", ASCENDING), ("target_id", ASCENDING), ("user_id", ASCENDING)],
            name="uq_group_tour_reports",
            unique=True,
        ),
        IndexModel([("created_at", DESCENDING)], name="ix_group_tour_reports_created"),
    ],
}
