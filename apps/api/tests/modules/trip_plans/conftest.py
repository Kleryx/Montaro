"""Helpers for the trip plan tests."""

import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from factories import user_factory
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.plans.schema import PLANS

TRIPS = "/api/v1/trip-plans"
PUBLIC = "/api/v1/public/trip-plans"
NOW = datetime(2026, 7, 14, 12, 0, tzinfo=UTC)

LoginAs = Callable[..., Awaitable[Any]]


def iso(value: datetime) -> str:
    return value.isoformat()


def body(trail_id: uuid.UUID | None = None, **overrides: Any) -> dict[str, Any]:
    """A valid create body: starts in an hour, returns in 5 hours (from the real clock)."""
    start = datetime.now(UTC) + timedelta(hours=1)
    values: dict[str, Any] = {
        "plan_id": None,
        "trail_id": str(trail_id) if trail_id else None,
        "start_at": iso(start),
        "expected_return_at": iso(start + timedelta(hours=4)),
        "contact": {"name": "Mihai Ionescu", "email": "mihai@exemplu.ro"},
        "notes": "Pornesc de la Cabana Caraiman.",
    }
    return {**values, **overrides}


async def login(db: Database, login_as: LoginAs, **fields: Any) -> Document:
    user = await user_factory(db, **fields)
    await login_as(user)
    return user


async def saved_plan(db: Database, user_id: uuid.UUID, name: str = "Spre Caraiman") -> Document:
    stamp = m.now()
    doc: Document = {
        "_id": uuid.uuid4(),
        "user_id": user_id,
        "name": name,
        "description": None,
        "profile": "hiking",
        "waypoints": [],
        "geometry": {"type": "LineString", "coordinates": [[25.457, 45.404], [25.461, 45.41]]},
        "stats": {
            "length_m": 1000, "ascent_m": 10, "descent_m": 0, "duration_s": 600,
            "min_ele_m": None, "max_ele_m": None,
        },
        "visibility": "private",
        "created_at": stamp,
        "updated_at": stamp,
    }  # fmt: skip
    await db[PLANS].insert_one(doc)
    return doc


async def create(client: AsyncClient, payload: dict[str, Any]) -> dict[str, Any]:
    response = await client.post(TRIPS, json=payload)
    assert response.status_code == 201, response.text
    created: dict[str, Any] = response.json()
    return created


def token_from(message_text: str, kind: str = "confirm") -> str:
    """The token in the accept or decline link of the contact e-mail."""
    marker = f"/trip-plans/{kind}?token="
    start = message_text.index(marker) + len(marker)
    return message_text[start:].split()[0].strip(")")
