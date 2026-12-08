"""Helpers for the marking reports tests."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from factories import user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.modules.marking_reports.schema import MARKING_REPORTS

# Inside the area of `factories.AREA_GEOM` (Bucegi) and far from it (lon, lat).
INSIDE = [25.46, 45.40]
OUTSIDE = [24.0, 46.5]
URL = "/api/v1/marking-reports"
ADMIN_URL = "/api/v1/admin/marking-reports"


def point(coordinates: list[float] | None = None) -> dict[str, Any]:
    return {"type": "Point", "coordinates": coordinates or INSIDE}


def body(**overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "geometry": point(),
        "kind": "damaged",
        "text": "Banda roșie e ștearsă de la bifurcație.",
        "observed_on": datetime.now(UTC).date().isoformat(),
    }
    return {**base, **overrides}


async def verified_user(db: Database, **fields: Any) -> Document:
    return await user_factory(db, email_verified_at=datetime.now(UTC), **fields)


async def report(client: AsyncClient, **overrides: Any) -> dict[str, Any]:
    response = await client.post(URL, json=body(**overrides))
    assert response.status_code == 201, response.text
    out: dict[str, Any] = response.json()
    return out


async def insert_report(db: Database, **overrides: Any) -> Document:
    """A report written straight to the collection (no session, no daily limit)."""
    now = datetime.now(UTC).replace(microsecond=0)
    doc: Document = {
        "_id": uuid.uuid4(),
        "trail_id": None,
        "user_id": uuid.uuid4(),
        "geometry": point(),
        "kind": "missing",
        "text": None,
        "observed_on": now.replace(hour=0, minute=0, second=0) - timedelta(days=1),
        "status": "open",
        "note": None,
        "hidden": False,
        "created_at": now,
        "updated_at": now,
        **overrides,
    }
    await db[MARKING_REPORTS].insert_one(doc)
    return doc
