"""MongoDB access for pipelines (synchronous PyMongo; see ADR 0002).

Collections, validators and indexes are defined by the API in `montaro_api.core.schema`;
pipelines only read and write documents.
"""

from collections.abc import Iterable, Iterator
from typing import Any

from montaro_api.core.db import CODEC_OPTIONS
from pymongo import MongoClient
from pymongo.collection import Collection
from pymongo.database import Database

from montaro_pipelines.common.config import get_settings

Document = dict[str, Any]
BATCH_SIZE = 1000


def connect(url: str | None = None) -> MongoClient[Document]:
    return MongoClient(
        url or get_settings().mongodb_url,
        tz_aware=True,
        uuidRepresentation="standard",
        serverSelectionTimeoutMS=5000,
    )


def database_of(client: MongoClient[Document]) -> Database[Document]:
    """The database named in the connection URL."""
    return client.get_default_database(codec_options=CODEC_OPTIONS)


def _batches(docs: Iterable[Document], size: int) -> Iterator[list[Document]]:
    batch: list[Document] = []
    for doc in docs:
        batch.append(doc)
        if len(batch) == size:
            yield batch
            batch = []
    if batch:
        yield batch


def insert_batched(
    collection: Collection[Document], docs: Iterable[Document], batch_size: int = BATCH_SIZE
) -> int:
    """Bulk-load documents in batches (the MongoDB counterpart of COPY); returns the count."""
    count = 0
    for batch in _batches(docs, batch_size):
        count += len(collection.insert_many(batch, ordered=False).inserted_ids)
    return count
