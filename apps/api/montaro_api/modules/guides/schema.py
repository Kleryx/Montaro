"""Public profiles of verified mountain guides (the SQL migration `guides_0001` of issue #188,
ADR 0002).

SQL -> MongoDB: the table `guide_profiles(user_id pk, …)` becomes the collection
`guide_profiles`, whose `_id` is the user's id (one profile per user, like the former primary
key). `languages` and `area_ids` are arrays instead of SQL arrays; the areas are checked by
`service.put_profile`, as the former foreign keys did. `display_name_normalized` keeps the list
in alphabetical order without diacritics.
"""

from pymongo import ASCENDING, IndexModel

GUIDE_PROFILES = "guide_profiles"

LANGUAGES = (("ro", "en", "hu", "de", "fr", "it", "es", "uk", "ru", "sr"))
MAX_BIO = 2000
MAX_CERTIFICATIONS = 500
MAX_AREAS = 20
MAX_URL = 300

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    GUIDE_PROFILES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "display_name",
                "display_name_normalized",
                "bio",
                "languages",
                "area_ids",
                "certifications_text",
                "contact_url",
                "public",
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "display_name": {"bsonType": "string", "minLength": 2, "maxLength": 80},
                "display_name_normalized": {"bsonType": "string"},
                "bio": {"bsonType": ["string", "null"], "maxLength": MAX_BIO},
                "languages": {
                    "bsonType": "array",
                    "uniqueItems": True,
                    "items": {"enum": list(LANGUAGES)},
                },
                "area_ids": {
                    "bsonType": "array",
                    "uniqueItems": True,
                    "maxItems": MAX_AREAS,
                    "items": _UUID,
                },
                "certifications_text": {
                    "bsonType": "string",
                    "minLength": 1,
                    "maxLength": MAX_CERTIFICATIONS,
                },
                "contact_url": {"bsonType": ["string", "null"], "maxLength": MAX_URL},
                "public": {"bsonType": "bool"},
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    GUIDE_PROFILES: [
        IndexModel(
            [("public", ASCENDING), ("display_name_normalized", ASCENDING), ("_id", ASCENDING)],
            name="ix_guide_profiles_public_name",
        ),
        IndexModel([("area_ids", ASCENDING)], name="ix_guide_profiles_areas"),
    ]
}
