"""Collections of the translation module (the SQL migration `translation_0001` of issue #212).

- `translations`: the cache. One document per (target, language, text hash); the hash changes when
  the original is edited, so an edited review is translated again. The SQL composite key is a
  unique index.
"""

from pymongo import ASCENDING, IndexModel

TRANSLATIONS = "translations"
TARGET_TYPES = ("review", "report", "question", "answer")
LANGUAGES = ("ro", "en")

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    TRANSLATIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "target_type",
                "target_id",
                "lang",
                "text_hash",
                "text",
                "provider",
                "created_at",
            ],
            "properties": {
                "_id": _UUID,
                "target_type": {"enum": list(TARGET_TYPES)},
                "target_id": _UUID,
                "lang": {"enum": list(LANGUAGES)},
                "text_hash": {"bsonType": "string"},
                "text": {"bsonType": "string"},
                "provider": {"bsonType": "string"},
                "created_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    TRANSLATIONS: [
        IndexModel(
            [
                ("target_type", ASCENDING),
                ("target_id", ASCENDING),
                ("lang", ASCENDING),
                ("text_hash", ASCENDING),
            ],
            name="uq_translations",
            unique=True,
        )
    ]
}
