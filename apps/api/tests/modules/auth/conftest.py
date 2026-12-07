"""Helpers for the auth tests."""

import re
from typing import Any

import pytest
from factories import user_factory
from httpx import AsyncClient, Response
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.mail import OutgoingEmail
from montaro_api.modules.auth import crypto

PASSWORD = "oare-cum-merge-vremea-9"  # noqa: S105
REGISTER = "/api/v1/auth/register"
VERIFY = "/api/v1/auth/verify-email"
LOGIN = "/api/v1/auth/login"
LOGOUT = "/api/v1/auth/logout"
ME = "/api/v1/auth/me"


@pytest.fixture(autouse=True)
def _services(db: Database, fake_redis: Any) -> None:
    """Every auth test needs the database and Redis (the latter is faked)."""


def registration(email: str = "ana@exemplu.ro", **overrides: Any) -> dict[str, Any]:
    return {
        "email": email,
        "password": PASSWORD,
        "display_name": "Ana Pop",
        "locale": "ro",
        "accepted_terms_version": "2026-12",
        **overrides,
    }


def token_in(message: OutgoingEmail) -> str:
    """The token inside the verification link of an e-mail."""
    found = re.search(r"verify-email\?token=([A-Za-z0-9_-]+)", message.text)
    assert found, message.text
    return found.group(1)


async def verified_user(db: Database, email: str = "ana@exemplu.ro", **fields: Any) -> Document:
    values: dict[str, Any] = {
        "email": email,
        "password_hash": crypto.hash_password(PASSWORD),
        "email_verified_at": m.now(),
        **fields,
    }
    return await user_factory(db, **values)


async def login(client: AsyncClient, email: str = "ana@exemplu.ro", **headers: str) -> Response:
    return await client.post(LOGIN, json={"email": email, "password": PASSWORD}, headers=headers)
