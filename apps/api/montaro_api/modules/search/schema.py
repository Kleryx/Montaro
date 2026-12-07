"""The `search_documents` collection, MongoDB version of the SQL materialized view (issue #38).

One document per searchable text: a trail's name, `ref` and ends, a place's name and aliases,
an area's name. `trigrams` holds the pg_trgm-style trigrams of `normalized`, so candidates are
found through a multikey index instead of a GIN trigram index.
"""

from pymongo import ASCENDING, IndexModel

SEARCH_DOCUMENTS = "search_documents"
DOC_TYPES = ("trail", "poi", "area")

VALIDATORS = {
    SEARCH_DOCUMENTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "doc_type",
                "ref_id",
                "name",
                "normalized",
                "trigrams",
                "center",
                "boost",
                "generation",
            ],  # fmt: skip
            "properties": {
                "_id": {"bsonType": "string"},
                "doc_type": {"enum": list(DOC_TYPES)},
                "ref_id": {"bsonType": "binData"},
                "slug": {"bsonType": ["string", "null"]},
                "name": {"bsonType": "string"},
                "normalized": {"bsonType": "string", "minLength": 1},
                "trigrams": {"bsonType": "array", "items": {"bsonType": "string"}},
                "center": {
                    "bsonType": "array",
                    "minItems": 2,
                    "maxItems": 2,
                    "items": {"bsonType": "double"},
                },
                "boost": {"bsonType": "double", "minimum": 0},
                "category": {"bsonType": ["string", "null"]},
                "subtitle": {"bsonType": ["string", "null"]},
                "marking": {"bsonType": ["object", "null"]},
                "length_m": {"bsonType": ["int", "long", "null"]},
                "generation": {"bsonType": "string"},
            },
        }
    }
}

INDEXES = {
    SEARCH_DOCUMENTS: [
        IndexModel([("trigrams", ASCENDING)], name="ix_search_documents_trigrams"),
        IndexModel([("normalized", ASCENDING)], name="ix_search_documents_normalized"),
        IndexModel([("doc_type", ASCENDING)], name="ix_search_documents_doc_type"),
        IndexModel([("generation", ASCENDING)], name="ix_search_documents_generation"),
    ]
}
