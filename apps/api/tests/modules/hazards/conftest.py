"""Helpers for the hazards tests."""

from datetime import UTC, datetime, timedelta
from typing import Any

from factories import user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database, Document

LON, LAT = 25.46, 45.40
URL = "/api/v1/hazards"


def body(hours_ago: float = 2, **overrides: Any) -> dict[str, Any]:
    observed = datetime.now(UTC) - timedelta(hours=hours_ago)
    base: dict[str, Any] = {
        "type": "bear",
        "geometry": {"type": "Point", "coordinates": [LON, LAT]},
        "observed_at": observed.isoformat(),
        "text": "Urs văzut lângă potecă.",
        "photo_ids": [],
    }
    return {**base, **overrides}


async def verified_user(db: Database, **fields: Any) -> Document:
    return await user_factory(db, email_verified_at=datetime.now(UTC), **fields)


async def report(client: AsyncClient, **overrides: Any) -> dict[str, Any]:
    response = await client.post(URL, json=body(**overrides))
    assert response.status_code == 201, response.text
    out: dict[str, Any] = response.json()
    return out
