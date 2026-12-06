"""Shared fixtures: a fresh MongoDB test database per test, HTTP client, fake Redis, e-mail
outbox, mocked S3 and `login_as`."""

import asyncio
import sys
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from pathlib import Path
from typing import Any

import boto3
import fakeredis
import pytest
import pytest_asyncio
from fastapi import FastAPI, Request
from httpx import ASGITransport, AsyncClient
from montaro_api.core import mail
from montaro_api.core import models as m
from montaro_api.core import storage as storage_module
from montaro_api.core.config import get_settings
from montaro_api.core.db import CODEC_OPTIONS, Database, Document, get_db, make_client
from montaro_api.core.mail import OutgoingEmail
from montaro_api.core.redis import redis_client
from montaro_api.core.schema import ensure_schema
from montaro_api.core.security import CurrentUser
from montaro_api.main import create_app
from moto import mock_aws

# Lets test files `import factories`.
sys.path.insert(0, str(Path(__file__).resolve().parent))
TEST_DATABASE_URL = get_settings().mongodb_url_test
BUCKETS = ("montaro-data", "montaro-media", "montaro-tiles", "montaro-exports")


def _database_reachable() -> bool:
    async def ping() -> None:
        client = make_client(TEST_DATABASE_URL)
        try:
            await client.admin.command("ping")
        finally:
            await client.close()

    try:
        asyncio.run(asyncio.wait_for(ping(), timeout=5))
    except Exception:  # noqa: BLE001 - any failure means "no test database"
        return False
    return True


@pytest.fixture(scope="session")
def mongo_available() -> str:
    if not _database_reachable():
        pytest.skip("baza de test indisponibilă: rulează `make dev`")
    return TEST_DATABASE_URL


@pytest.fixture
def app() -> FastAPI:
    return create_app()


@pytest_asyncio.fixture
async def db(mongo_available: str, app: FastAPI) -> AsyncIterator[Database]:
    """A new database with the full schema for each test, dropped afterwards; also used by the
    app."""
    client = make_client(mongo_available)
    database: Database = client.get_database(
        f"montaro_test_{uuid.uuid4().hex[:12]}", codec_options=CODEC_OPTIONS
    )
    await ensure_schema(database)

    async def override() -> AsyncIterator[Database]:
        yield database

    app.dependency_overrides[get_db] = override
    app.state.test_db = database
    try:
        yield database
    finally:
        await client.drop_database(database.name)
        await client.close()


@pytest.fixture
def fake_redis(app: FastAPI) -> fakeredis.aioredis.FakeRedis:
    redis = fakeredis.aioredis.FakeRedis(decode_responses=True)
    app.dependency_overrides[redis_client] = lambda: redis
    return redis


@pytest_asyncio.fixture
async def client(
    app: FastAPI, fake_redis: fakeredis.aioredis.FakeRedis
) -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as http:
        yield http


class _Outbox(list[OutgoingEmail]):
    async def send(self, message: OutgoingEmail) -> None:
        self.append(message)


@pytest.fixture
def outbox() -> Iterator[list[OutgoingEmail]]:
    box = _Outbox()
    previous = mail.set_transport(box)
    try:
        yield box
    finally:
        mail.set_transport(previous)


@pytest.fixture
def s3(monkeypatch: pytest.MonkeyPatch) -> Iterator[Any]:
    """Mocked S3 (moto) with the four buckets; `storage(...)` uses it."""
    with mock_aws():
        client = boto3.client("s3", region_name="us-east-1")
        for bucket in BUCKETS:
            client.create_bucket(Bucket=bucket)
        monkeypatch.setattr(storage_module, "make_client", lambda: client)
        yield client


class _StaticBackend:
    def __init__(self, user: CurrentUser) -> None:
        self.user = user

    async def get_user(self, request: Request) -> CurrentUser | None:
        return self.user


RoleSpec = str | tuple[str, str, Any]


@pytest.fixture
def login_as(app: FastAPI) -> Callable[..., Awaitable[CurrentUser]]:
    """`await login_as(user, roles=[...])`: the app sees `user` as logged in, with those roles.
    A role is `"admin"` (global) or `("park_admin", "area", area_id)`."""

    async def login(user: Document, roles: list[RoleSpec] | None = None) -> CurrentUser:
        if roles:
            database: Database | None = getattr(app.state, "test_db", None)
            if database is None:
                raise RuntimeError("login_as with roles needs the db fixture")
            for role in roles:
                name, scope_type, scope_id = (role, None, None) if isinstance(role, str) else role
                await database[m.USER_ROLES].insert_one(
                    m.new_document(
                        m.USER_ROLES,
                        user_id=user["_id"],
                        role=name,
                        scope_type=scope_type,
                        scope_id=scope_id,
                    )
                )
        current = CurrentUser(
            id=user["_id"], display_name=user["display_name"], locale=user["locale"]
        )
        app.state.session_backend = _StaticBackend(current)
        return current

    return login
