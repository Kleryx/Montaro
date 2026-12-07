"""Helpers for the reviews tests."""

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.modules.reviews.schema import REVIEWS
from montaro_api.modules.trust import service as trust_service
from tests.factories import user_factory

LoginAs = Any


@pytest.fixture(autouse=True)
def regular_users(monkeypatch: pytest.MonkeyPatch) -> None:
    """These tests cover the module's own limits: users here are `regular`, not new accounts
    (#119). The limits for new accounts are tested in `tests/modules/trust`."""

    async def regular(*_: object, **__: object) -> str:
        return "regular"

    monkeypatch.setattr(trust_service, "user_level", regular)


def url(slug: str) -> str:
    return f"/api/v1/trails/{slug}/reviews"


def body(**overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "rating": 4,
        "text": "Potecă bine marcată, multă umbră.",
        "hiked_on": (date.today() - timedelta(days=3)).isoformat(),
    }
    return {**base, **overrides}


async def verified_user(db: Database, **fields: Any) -> Document:
    return await user_factory(db, email_verified_at=datetime.now(UTC), **fields)


async def as_user(db: Database, login_as: LoginAs, **fields: Any) -> Document:
    user = await verified_user(db, **fields)
    await login_as(user)
    return user


async def write(client: AsyncClient, slug: str, **overrides: Any) -> dict[str, Any]:
    response = await client.put(f"{url(slug)}/me", json=body(**overrides))
    assert response.status_code == 200, response.text
    out: dict[str, Any] = response.json()
    return out


async def review_row(
    db: Database,
    trail: Document,
    user: Document,
    rating: int,
    *,
    status: str = "visible",
    minutes_ago: int = 0,
    helpful_count: int = 0,
) -> Document:
    stamp = datetime.now(UTC) - timedelta(minutes=minutes_ago)
    doc: Document = {
        "_id": uuid.uuid4(),
        "trail_id": trail["_id"],
        "user_id": user["_id"],
        "rating": rating,
        "text": "",
        "hiked_on": "2026-08-01",
        "status": status,
        "helpful_count": helpful_count,
        "created_at": stamp,
        "updated_at": stamp,
    }
    await db[REVIEWS].insert_one(doc)
    return doc
