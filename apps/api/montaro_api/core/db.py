"""MongoDB client and database (PyMongo async API). See ADR 0002."""

from collections.abc import AsyncIterator
from functools import lru_cache
from typing import Any

from bson.binary import UuidRepresentation
from bson.codec_options import CodecOptions
from pymongo import AsyncMongoClient
from pymongo.asynchronous.database import AsyncDatabase

from montaro_api.core.config import get_settings

Document = dict[str, Any]
Database = AsyncDatabase[Document]

CODEC_OPTIONS: CodecOptions[Document] = CodecOptions(
    tz_aware=True, uuid_representation=UuidRepresentation.STANDARD
)


# Connections kept open, so that reads started together do not wait for a new TLS handshake.
MIN_POOL_SIZE = 10


def make_client(url: str) -> AsyncMongoClient[Document]:
    return AsyncMongoClient(
        url,
        tz_aware=True,
        uuidRepresentation="standard",
        serverSelectionTimeoutMS=5000,
        minPoolSize=MIN_POOL_SIZE,
    )


@lru_cache
def get_client() -> AsyncMongoClient[Document]:
    return make_client(get_settings().mongodb_url)


def database_of(client: AsyncMongoClient[Document]) -> Database:
    """The database named in the connection URL."""
    return client.get_default_database(codec_options=CODEC_OPTIONS)


async def get_db() -> AsyncIterator[Database]:
    """FastAPI dependency: the application database."""
    yield database_of(get_client())
