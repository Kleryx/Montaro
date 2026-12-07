"""Shared MongoDB test database: one per pytest worker, emptied after every test.

Creating the full schema (collections, validators, indexes) takes far longer than most tests, so
each worker creates it once and reuses the database. After a test, documents are deleted,
collections the test added are dropped, and the schema is re-applied if the test dropped one.
"""

import asyncio
import os
import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from montaro_api.core.config import get_settings
from montaro_api.core.db import CODEC_OPTIONS, make_client
from montaro_api.core.schema import ensure_schema
from pymongo import MongoClient
from pymongo.errors import PyMongoError

SKIP_REASON = "baza de test indisponibilă: rulează `make dev`"

Document = dict[str, Any]


def _apply_schema(url: str, name: str) -> None:
    async def run() -> None:
        client = make_client(url)
        try:
            await ensure_schema(client.get_database(name, codec_options=CODEC_OPTIONS))
        finally:
            await client.close()

    asyncio.run(run())


class _SharedDatabase:
    def __init__(self, url: str) -> None:
        self.url = url
        worker = os.environ.get("PYTEST_XDIST_WORKER", "main")
        self.name = f"montaro_test_{worker}_{uuid.uuid4().hex[:8]}"
        self.client: MongoClient[Document] = MongoClient(
            url, tz_aware=True, uuidRepresentation="standard", serverSelectionTimeoutMS=5000
        )
        _apply_schema(url, self.name)
        self.baseline = set(self.client[self.name].list_collection_names())

    def reset(self) -> None:
        database = self.client[self.name]
        names = set(database.list_collection_names())
        for name in names - self.baseline:
            database.drop_collection(name)
        for name in names & self.baseline:
            database[name].delete_many({})
        if not self.baseline <= names:
            _apply_schema(self.url, self.name)

    def close(self) -> None:
        self.client.drop_database(self.name)
        self.client.close()


@pytest.fixture(scope="session")
def _shared_database() -> Iterator[_SharedDatabase | None]:
    url = get_settings().mongodb_url_test
    try:
        shared = _SharedDatabase(url)
    except PyMongoError:
        yield None
        return
    try:
        yield shared
    finally:
        shared.close()


@pytest.fixture
def test_db_name(_shared_database: _SharedDatabase | None) -> Iterator[str]:
    """Name of an empty test database with the full schema; skips without MongoDB."""
    if _shared_database is None:
        pytest.skip(SKIP_REASON)
    try:
        yield _shared_database.name
    finally:
        _shared_database.reset()
