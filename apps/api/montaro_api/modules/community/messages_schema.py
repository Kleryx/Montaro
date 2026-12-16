"""Collections of the community messages (issue #1339); merged into `schema.py`.

- `community_conversations`: a `direct` chat of two people (`member_ids`, `direct_key` is the two
  ids sorted, so there is one chat per pair), a `group` of friends (`member_ids`, a title) or the
  chat of one `club` (`club_id`; the members are the members of the club at any moment, so
  nothing is copied). `last_message_at` orders the list.
- `community_messages`: one message. `attachment` is a trail, a plan or a photo of the author;
  `kind: "join"` is the question "vin cu mine?" and always carries a plan. `responses` holds one
  answer per person. A message has no place or live position: nothing in this module stores one.
- `community_conversation_reads`: when each person last read each conversation.
- `community_message_reports`: a report of a message. It keeps a copy of the reported text, so a
  moderator can read it even after the author deleted the message; it is removed with the account
  of the reporter or of the author.
"""

from typing import Any

from pymongo import ASCENDING, DESCENDING, IndexModel

CONVERSATIONS = "community_conversations"
MESSAGES = "community_messages"
READS = "community_conversation_reads"
MESSAGE_REPORTS = "community_message_reports"

CONVERSATION_KINDS = ("direct", "group", "club")
ATTACHMENT_KINDS = ("trail", "plan", "photo")
MESSAGE_KINDS = ("text", "join")
ANSWERS = ("yes", "maybe", "no")
REPORT_REASONS = ("spam", "offensive", "personal_data", "dangerous_advice", "other")

MAX_MESSAGE_TEXT = 2000
MAX_GROUP_MEMBERS = 12
MAX_TITLE = 80

_UUID = {"bsonType": "binData"}
_DATE = {"bsonType": "date"}

VALIDATORS: dict[str, Any] = {
    CONVERSATIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "kind", "created_by", "last_message_at", "created_at"],
            "properties": {
                "_id": _UUID,
                "kind": {"enum": list(CONVERSATION_KINDS)},
                "member_ids": {"bsonType": "array", "maxItems": MAX_GROUP_MEMBERS, "items": _UUID},
                "direct_key": {"bsonType": ["string", "null"]},
                "club_id": {"bsonType": ["binData", "null"]},
                "title": {"bsonType": ["string", "null"], "maxLength": MAX_TITLE},
                # False until the first message: a chat somebody opened for you stays hidden.
                "has_messages": {"bsonType": "bool"},
                "created_by": _UUID,
                "last_message_at": _DATE,
                "created_at": _DATE,
            },
        }
    },
    MESSAGES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "conversation_id", "author_id", "kind", "text", "created_at"],
            "properties": {
                "_id": _UUID,
                "conversation_id": _UUID,
                "author_id": _UUID,
                "kind": {"enum": list(MESSAGE_KINDS)},
                "text": {"bsonType": "string", "maxLength": MAX_MESSAGE_TEXT},
                "attachment": {
                    "bsonType": ["object", "null"],
                    "required": ["kind", "id"],
                    "properties": {"kind": {"enum": list(ATTACHMENT_KINDS)}, "id": _UUID},
                },
                "responses": {
                    "bsonType": "array",
                    "items": {
                        "bsonType": "object",
                        "required": ["user_id", "answer", "at"],
                        "properties": {
                            "user_id": _UUID,
                            "answer": {"enum": list(ANSWERS)},
                            "at": _DATE,
                        },
                    },
                },
                "created_at": _DATE,
            },
        }
    },
    READS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "conversation_id", "user_id", "read_at"],
            "properties": {
                "_id": _UUID,
                "conversation_id": _UUID,
                "user_id": _UUID,
                "read_at": _DATE,
            },
        }
    },
    MESSAGE_REPORTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "message_id",
                "conversation_id",
                "reporter_id",
                "author_id",
                "reason",
                "text_copy",
                "created_at",
            ],
            "properties": {
                "_id": _UUID,
                "message_id": _UUID,
                "conversation_id": _UUID,
                "reporter_id": _UUID,
                "author_id": _UUID,
                "reason": {"enum": list(REPORT_REASONS)},
                "text": {"bsonType": ["string", "null"], "maxLength": 500},
                "text_copy": {"bsonType": "string"},
                "attachment": {"bsonType": ["object", "null"]},
                "created_at": _DATE,
            },
        }
    },
}

INDEXES: dict[str, list[IndexModel]] = {
    CONVERSATIONS: [
        IndexModel(
            [("direct_key", ASCENDING)],
            name="uq_community_conversations_direct",
            unique=True,
            partialFilterExpression={"direct_key": {"$type": "string"}},
        ),
        IndexModel(
            [("club_id", ASCENDING)],
            name="uq_community_conversations_club",
            unique=True,
            partialFilterExpression={"club_id": {"$type": "binData"}},
        ),
        IndexModel(
            [("member_ids", ASCENDING), ("last_message_at", DESCENDING)],
            name="ix_community_conversations_member",
        ),
    ],
    MESSAGES: [
        IndexModel(
            [("conversation_id", ASCENDING), ("created_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_community_messages_conversation",
        ),
        IndexModel([("author_id", ASCENDING), ("created_at", DESCENDING)], name="ix_community_messages_author"),
        IndexModel([("created_at", ASCENDING)], name="ix_community_messages_created"),
    ],
    READS: [
        IndexModel(
            [("conversation_id", ASCENDING), ("user_id", ASCENDING)],
            name="uq_community_conversation_reads",
            unique=True,
        ),
        IndexModel([("user_id", ASCENDING)], name="ix_community_conversation_reads_user"),
    ],
    MESSAGE_REPORTS: [
        IndexModel(
            [("message_id", ASCENDING), ("reporter_id", ASCENDING)],
            name="uq_community_message_reports",
            unique=True,
        ),
        IndexModel([("created_at", DESCENDING)], name="ix_community_message_reports_recent"),
        IndexModel([("author_id", ASCENDING)], name="ix_community_message_reports_author"),
    ],
}
