"""A fresh MongoDB test database with the full schema for each test (skipped when unreachable)."""

import asyncio
import os
import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from montaro_api.core.db import CODEC_OPTIONS
from montaro_api.core.schema import ensure_schema
from montaro_pipelines.common.db import connect
from pymongo import AsyncMongoClient, MongoClient
from pymongo.database import Database
from pymongo.errors import PyMongoError

TEST_URL = os.environ.get("MONGODB_URL_TEST", "mongodb://localhost:27017/montaro_test")


@pytest.fixture(scope="session")
def mongo_url() -> str:
    try:
        client: MongoClient[dict[str, Any]] = MongoClient(TEST_URL, serverSelectionTimeoutMS=3000)
        client.admin.command("ping")
        client.close()
    except PyMongoError:
        pytest.skip("baza de test indisponibilă: rulează `make dev`")
    return TEST_URL


async def _apply_schema(url: str, name: str) -> None:
    client: AsyncMongoClient[dict[str, Any]] = AsyncMongoClient(
        url, tz_aware=True, uuidRepresentation="standard"
    )
    try:
        await ensure_schema(client.get_database(name, codec_options=CODEC_OPTIONS))
    finally:
        await client.close()


@pytest.fixture
def db(mongo_url: str) -> Iterator[Database[dict[str, Any]]]:
    name = f"montaro_test_{uuid.uuid4().hex[:12]}"
    asyncio.run(_apply_schema(mongo_url, name))
    client = connect(mongo_url)
    try:
        yield client.get_database(name, codec_options=CODEC_OPTIONS)
    finally:
        client.drop_database(name)
        client.close()
