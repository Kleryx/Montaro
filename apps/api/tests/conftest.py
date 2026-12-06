"""Shared fixtures: migrated test database with per-test rollback, HTTP client, fake Redis,
e-mail outbox, mocked S3 and `login_as`."""

import asyncio
import sys
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from pathlib import Path
from typing import Any

import boto3
import fakeredis
import pytest
import pytest_asyncio
from alembic import command
from alembic.config import Config
from fastapi import FastAPI, Request
from httpx import ASGITransport, AsyncClient
from montaro_api.core import mail
from montaro_api.core import storage as storage_module
from montaro_api.core.config import get_settings
from montaro_api.core.db import get_session
from montaro_api.core.mail import OutgoingEmail
from montaro_api.core.models import User, UserRole
from montaro_api.core.redis import redis_client
from montaro_api.core.security import CurrentUser
from montaro_api.main import create_app
from moto import mock_aws
from sqlalchemy import NullPool, text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

API_DIR = Path(__file__).resolve().parents[1]
# Lets test files `import factories`.
sys.path.insert(0, str(Path(__file__).resolve().parent))
TEST_DATABASE_URL = get_settings().database_url_test
BUCKETS = ("montaro-data", "montaro-media", "montaro-tiles", "montaro-exports")


def _database_reachable() -> bool:
    async def ping() -> None:
        engine = create_async_engine(TEST_DATABASE_URL, poolclass=NullPool)
        try:
            async with engine.connect() as conn:
                await conn.execute(text("SELECT 1"))
        finally:
            await engine.dispose()

    try:
        asyncio.run(asyncio.wait_for(ping(), timeout=5))
    except Exception:  # noqa: BLE001 - any failure means "no test database"
        return False
    return True


@pytest.fixture(scope="session")
def migrated_db() -> str:
    """The `montaro_test` database migrated to all heads, once per session."""
    if not _database_reachable():
        pytest.skip("baza de test indisponibilă: rulează `make dev`")
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.set_main_option("sqlalchemy.url", TEST_DATABASE_URL)
    cfg.attributes["configure_logger"] = False
    command.upgrade(cfg, "heads")
    return TEST_DATABASE_URL


@pytest.fixture
def app() -> FastAPI:
    return create_app()


@pytest_asyncio.fixture
async def db_session(migrated_db: str, app: FastAPI) -> AsyncIterator[AsyncSession]:
    """A session inside a transaction that is rolled back after the test; also used by the app."""
    engine = create_async_engine(migrated_db, poolclass=NullPool)
    connection = await engine.connect()
    transaction = await connection.begin()
    session = AsyncSession(
        bind=connection, join_transaction_mode="create_savepoint", expire_on_commit=False
    )

    async def override() -> AsyncIterator[AsyncSession]:
        yield session

    app.dependency_overrides[get_session] = override
    app.state.test_session = session
    try:
        yield session
    finally:
        await session.close()
        await transaction.rollback()
        await connection.close()
        await engine.dispose()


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

    async def login(user: User, roles: list[RoleSpec] | None = None) -> CurrentUser:
        if roles:
            session: AsyncSession | None = getattr(app.state, "test_session", None)
            if session is None:
                raise RuntimeError("login_as with roles needs the db_session fixture")
            for role in roles:
                name, scope_type, scope_id = (role, None, None) if isinstance(role, str) else role
                session.add(
                    UserRole(user_id=user.id, role=name, scope_type=scope_type, scope_id=scope_id)
                )
            await session.flush()
        current = CurrentUser(id=user.id, display_name=user.display_name, locale=user.locale)
        app.state.session_backend = _StaticBackend(current)
        return current

    return login
