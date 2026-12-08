"""Collection of trail and plan collections (the SQL migration `collections_0001` of issue #201).

SQL -> MongoDB: the tables `collections` and `collection_items(collection_id, item_type, item_id,
position)` become one collection. The items (at most 200) are embedded as an ordered array, so
`position` is the index in the array and replacing the list is a single atomic update. The
`ON DELETE CASCADE` on users is `delete.py`. An item whose trail or plan is gone is left out of
the responses.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

COLLECTIONS = "collections"
VISIBILITIES = ("private", "link", "public")
ITEM_TYPES = ("trail", "plan")

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    COLLECTIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "name",
                "description",
                "visibility",
                "items",
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "name": {"bsonType": "string", "minLength": 1, "maxLength": 80},
                "description": {"bsonType": ["string", "null"], "maxLength": 1000},
                "visibility": {"enum": list(VISIBILITIES)},
                "items": {
                    "bsonType": "array",
                    "maxItems": 200,
                    "items": {
                        "bsonType": "object",
                        "required": ["type", "id"],
                        "properties": {"type": {"enum": list(ITEM_TYPES)}, "id": _UUID},
                    },
                },
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    COLLECTIONS: [
        IndexModel(
            [("user_id", ASCENDING), ("created_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_collections_user_created_at",
        ),
    ]
}
