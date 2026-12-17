"""Collection of the news module (#1032): items collected from public RSS/Atom feeds.

Only title, source, date, link and the summary offered by the feed are stored; the article
text is never copied. `sort_at` is the publication date, or the first fetch time when the feed
gives none (then `published_at` stays null, shown as unknown). `publisher` is the original site
when the source is an aggregator. `duplicate_of` is set on an item that tells the same story as
an earlier kept one (see `duplicates.py`); the list hides those.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

NEWS_ITEMS = "news_items"

VALIDATORS = {
    NEWS_ITEMS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "source_id", "title", "url", "sort_at", "fetched_at"],
            "properties": {
                "source_id": {"bsonType": "string"},
                "title": {"bsonType": "string"},
                "url": {"bsonType": "string"},
                "summary": {"bsonType": ["string", "null"]},
                "category": {"bsonType": ["string", "null"]},
                "search": {"bsonType": ["string", "null"]},
                "publisher": {"bsonType": ["string", "null"]},
                "publisher_url": {"bsonType": ["string", "null"]},
                "site": {"bsonType": ["string", "null"]},
                "duplicate_of": {"bsonType": ["binData", "null"]},
                "published_at": {"bsonType": ["date", "null"]},
                "sort_at": {"bsonType": "date"},
                "fetched_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    NEWS_ITEMS: [
        IndexModel([("url", ASCENDING)], name="uq_news_items_url", unique=True),
        IndexModel([("sort_at", DESCENDING), ("_id", DESCENDING)], name="ix_news_items_sort"),
        IndexModel(
            [("source_id", ASCENDING), ("sort_at", DESCENDING)], name="ix_news_items_source"
        ),
        IndexModel([("site", ASCENDING), ("sort_at", DESCENDING)], name="ix_news_items_site"),
    ]
}
