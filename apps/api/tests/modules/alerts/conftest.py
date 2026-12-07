"""Helpers for the alerts tests."""

from datetime import UTC, datetime, timedelta
from typing import Any

from factories import area_factory, trail_factory
from montaro_api.core.db import Database, Document

# Around Bucegi (lon, lat); 0.001 degrees of latitude is about 111 m.
LON, LAT = 25.46, 45.40
TRAIL = {"type": "MultiLineString", "coordinates": [[[LON, LAT], [LON, LAT + 0.02]]]}
ADMIN_URL = "/api/v1/admin/alerts"


def point(dlon_m: float = 0.0, lat: float = LAT + 0.01) -> dict[str, Any]:
    """A point `dlon_m` metres east of the trail (1 degree of longitude is about 78 km here)."""
    return {"type": "Point", "coordinates": [LON + dlon_m / 78_000, lat]}


def payload(**overrides: Any) -> dict[str, Any]:
    now = datetime.now(UTC)
    base: dict[str, Any] = {
        "type": "closure",
        "severity": "warning",
        "title": {"ro": "Traseu închis", "en": "Trail closed"},
        "body": {"ro": "Închis din cauza căderilor de pietre.", "en": None},
        "source": {"name": "Salvamont", "url": "https://salvamont.example/anunt"},
        "published_at": (now - timedelta(hours=2)).isoformat(),
        "valid_from": (now - timedelta(hours=1)).isoformat(),
        "valid_until": None,
        "geometry": point(),
        "trail_ids": [],
        "area_ids": [],
    }
    return {**base, **overrides}


async def make_trail(db: Database) -> Document:
    return await trail_factory(db, geom=TRAIL)


async def make_alert(client: Any, **overrides: Any) -> dict[str, Any]:
    response = await client.post(ADMIN_URL, json=payload(**overrides))
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


__all__ = ["ADMIN_URL", "area_factory", "make_alert", "make_trail", "payload", "point"]
