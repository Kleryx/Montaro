"""Collection `feedback_notes`: notes the team writes while testing the app.

Only administrators write and read them. An agent reads the open ones (`status = nou`) with the
module CLI, turns them into issues and marks them `preluat`.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

FEEDBACK_NOTES = "feedback_notes"

TYPES = ("bug", "idea", "other")
STATUSES = ("nou", "preluat", "rezolvat", "respins")

_UUID = {"bsonType": "binData"}
_TEXT_OR_NULL = {"bsonType": ["string", "null"]}

VALIDATORS = {
    FEEDBACK_NOTES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id", "user_id", "type", "text", "url", "status", "created_at", "updated_at"
            ],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "type": {"enum": list(TYPES)},
                "text": {"bsonType": "string", "minLength": 1, "maxLength": 5000},
                "url": {"bsonType": "string", "maxLength": 2000},
                "page_title": _TEXT_OR_NULL,
                "context": {
                    "bsonType": "object",
                    "properties": {
                        "locale": _TEXT_OR_NULL,
                        "theme": _TEXT_OR_NULL,
                        "viewport": _TEXT_OR_NULL,
                        "user_agent": _TEXT_OR_NULL,
                    },
                },
                "status": {"enum": list(STATUSES)},
                "issue_url": _TEXT_OR_NULL,
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    FEEDBACK_NOTES: [
        IndexModel([("created_at", DESCENDING), ("_id", DESCENDING)], name="ix_feedback_notes_new"),
        IndexModel(
            [("status", ASCENDING), ("created_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_feedback_notes_status",
        ),
        IndexModel([("user_id", ASCENDING)], name="ix_feedback_notes_user"),
    ]
}
