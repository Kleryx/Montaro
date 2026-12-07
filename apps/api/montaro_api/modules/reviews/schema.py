"""Collections of the reviews module (the SQL migration `reviews_0001` of issue #93).

- `reviews`: one document per (trail, user); the SQL `UNIQUE (trail_id, user_id)` is a unique
  index. `hiked_on` is a `YYYY-MM-DD` string, since BSON has no date-only type. `helpful_count` is
  kept on the review (it is the sort key of `sort=helpful`) and changed together with
  `review_helpful`.
- `review_helpful`: one document per (review, user); the SQL composite key is a unique index.

The SQL foreign keys with `ON DELETE CASCADE` are `delete.py` (users) and the moderation handler
(reviews); trails are retired, not deleted.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

REVIEWS = "reviews"
REVIEW_HELPFUL = "review_helpful"
STATUSES = ("visible", "hidden")

_UUID = {"bsonType": "binData"}
_DATE = {"bsonType": "date"}

VALIDATORS = {
    REVIEWS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "trail_id",
                "user_id",
                "rating",
                "text",
                "hiked_on",
                "status",
                "helpful_count",
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "trail_id": _UUID,
                "user_id": _UUID,
                "rating": {"bsonType": "int", "minimum": 1, "maximum": 5},
                "text": {"bsonType": "string", "maxLength": 2000},
                "hiked_on": {"bsonType": "string", "pattern": r"^\d{4}-\d{2}-\d{2}$"},
                "status": {"enum": list(STATUSES)},
                "helpful_count": {"bsonType": "int", "minimum": 0},
                "created_at": _DATE,
                "updated_at": _DATE,
            },
        }
    },
    REVIEW_HELPFUL: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "review_id", "user_id", "created_at"],
            "properties": {
                "_id": _UUID,
                "review_id": _UUID,
                "user_id": _UUID,
                "created_at": _DATE,
            },
        }
    },
}

INDEXES = {
    REVIEWS: [
        IndexModel(
            [("trail_id", ASCENDING), ("user_id", ASCENDING)], name="uq_reviews", unique=True
        ),
        IndexModel(
            [("trail_id", ASCENDING), ("created_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_reviews_trail_recent",
        ),
        IndexModel(
            [("trail_id", ASCENDING), ("helpful_count", DESCENDING), ("_id", DESCENDING)],
            name="ix_reviews_trail_helpful",
        ),
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="ix_reviews_user"),
    ],
    REVIEW_HELPFUL: [
        IndexModel(
            [("review_id", ASCENDING), ("user_id", ASCENDING)],
            name="uq_review_helpful",
            unique=True,
        ),
        IndexModel([("user_id", ASCENDING)], name="ix_review_helpful_user"),
    ],
}
