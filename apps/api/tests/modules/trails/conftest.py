"""Helpers for the trail list tests."""

from typing import Any

import pytest
from factories import trail_factory
from montaro_api.core.db import Database, Document


def pytest_configure(config: pytest.Config) -> None:
    config.addinivalue_line("markers", "slow: performance test with a large generated dataset")


def line(lon: float, lat: float, length_deg: float = 0.01) -> Document:
    """A short trail geometry starting at (lon, lat)."""
    return {
        "type": "MultiLineString",
        "coordinates": [[[lon, lat], [lon + length_deg, lat + length_deg]]],
    }


async def make_trail(
    db: Database, lon: float = 25.46, lat: float = 45.40, **fields: Any
) -> Document:
    values: dict[str, Any] = {
        "geom": line(lon, lat),
        "start_point": {"type": "Point", "coordinates": [lon, lat]},
    }
    return await trail_factory(db, **{**values, **fields})
