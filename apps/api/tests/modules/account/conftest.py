"""Helpers for the account tests: real sessions created through the login endpoint."""

import re
from typing import Any

import pytest
from httpx import AsyncClient, Response
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.mail import OutgoingEmail
from montaro_api.modules.auth import crypto
from tests.factories import user_factory

PASSWORD = "oare-cum-merge-vremea-9"  # noqa: S105
NEW_PASSWORD = "cabana-de-sub-vf-omu-77"  # noqa: S105
LOGIN = "/api/v1/auth/login"
ME = "/api/v1/me"
EMAIL = "/api/v1/me/email"
EMAIL_CONFIRM = "/api/v1/me/email/confirm"
PASSWORD_URL = "/api/v1/me/password"  # noqa: S105
SESSIONS_URL = "/api/v1/me/sessions"


@pytest.fixture(autouse=True)
def _services(db: Database, fake_redis: Any) -> None:
    """Every account test needs the database and Redis (the latter is faked)."""


async def verified_user(db: Database, email: str = "ana@exemplu.ro", **fields: Any) -> Document:
    values: dict[str, Any] = {
        "email": email,
        "password_hash": crypto.hash_password(PASSWORD),
        "email_verified_at": m.now(),
        **fields,
    }
    return await user_factory(db, **values)


async def login(client: AsyncClient, email: str = "ana@exemplu.ro", **headers: str) -> Response:
    # With a session cookie already present, the API requires the CSRF header on any POST.
    if "montaro_session" in client.cookies and "montaro_csrf" in client.cookies:
        headers = {"X-CSRF-Token": client.cookies["montaro_csrf"], **headers}
    return await client.post(LOGIN, json={"email": email, "password": PASSWORD}, headers=headers)


def csrf(client: AsyncClient) -> dict[str, str]:
    return {"X-CSRF-Token": client.cookies["montaro_csrf"]}


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def other_device(client: AsyncClient, user_agent: str = "Telefon/1.0") -> str:
    """A second session of the same user, opened as a mobile client; returns its token."""
    response = await login(client, **{"X-Client": "mobile", "User-Agent": user_agent})
    assert response.status_code == 200
    token = response.json()["token"]
    assert isinstance(token, str)
    return token


def link_token(message: OutgoingEmail) -> str:
    found = re.search(r"confirm-email-change\?token=([A-Za-z0-9_-]+)", message.text)
    assert found, message.text
    return found.group(1)
