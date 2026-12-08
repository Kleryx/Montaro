"""Collections of the trail_qa module (the SQL migration `trail_qa_0001` of issue #178).

- `questions`: one document per question about a trail. `author_notified_at` is set, atomically,
  when the first answer of somebody else arrives; that is what makes the e-mail go out once.
- `answers`: one document per answer; `trail_id` is copied from the question so the badges can be
  worked out without a second lookup.

The SQL foreign keys with `ON DELETE CASCADE` are `delete.py` (users), the moderation handlers
and the own-delete service (a question takes its answers with it); trails are retired, not
deleted.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

QUESTIONS = "questions"
ANSWERS = "answers"
STATUSES = ("visible", "hidden")

_UUID = {"bsonType": "binData"}
_DATE = {"bsonType": "date"}

VALIDATORS = {
    QUESTIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "trail_id", "user_id", "text", "status", "created_at"],
            "properties": {
                "_id": _UUID,
                "trail_id": _UUID,
                "user_id": _UUID,
                "text": {"bsonType": "string", "minLength": 10, "maxLength": 500},
                "status": {"enum": list(STATUSES)},
                "author_notified_at": {"bsonType": ["date", "null"]},
                "created_at": _DATE,
            },
        }
    },
    ANSWERS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "question_id",
                "trail_id",
                "user_id",
                "text",
                "status",
                "created_at",
            ],
            "properties": {
                "_id": _UUID,
                "question_id": _UUID,
                "trail_id": _UUID,
                "user_id": _UUID,
                "text": {"bsonType": "string", "minLength": 1, "maxLength": 1000},
                "status": {"enum": list(STATUSES)},
                "created_at": _DATE,
            },
        }
    },
}

INDEXES = {
    QUESTIONS: [
        IndexModel(
            [("trail_id", ASCENDING), ("created_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_questions_trail_recent",
        ),
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="ix_questions_user"),
    ],
    ANSWERS: [
        IndexModel(
            [("question_id", ASCENDING), ("created_at", ASCENDING), ("_id", ASCENDING)],
            name="ix_answers_question",
        ),
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="ix_answers_user"),
    ],
}
