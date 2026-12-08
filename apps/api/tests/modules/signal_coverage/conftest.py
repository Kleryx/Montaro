"""Helpers for the signal coverage tests."""

import hashlib
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from montaro_api.core.db import Database
from montaro_api.modules.signal_coverage.schema import SIGNAL_SAMPLES
from montaro_api.modules.signal_coverage.settings import get_signal_coverage_settings

LON, LAT = 25.46, 45.40
SAMPLES = "/api/v1/signal-samples"
CONSENT = "/api/v1/me/signal-consent"


@pytest.fixture(autouse=True)
def signal_secret(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("MONTARO_SIGNAL_COVERAGE_USER_HASH_SECRET", "test-secret")
    get_signal_coverage_settings.cache_clear()
    yield
    get_signal_coverage_settings.cache_clear()


def sample(minutes_ago: float = 5, **overrides: Any) -> dict[str, Any]:
    at = datetime.now(UTC) - timedelta(minutes=minutes_ago)
    base: dict[str, Any] = {
        "lon": LON,
        "lat": LAT,
        "recorded_at": at.isoformat(),
        "network_type": "4g",
        "signal_level": 3,
        "carrier_mcc_mnc": "226-01",
    }
    return {**base, **overrides}


async def seed(
    db: Database,
    users: int,
    per_user: int = 1,
    network: str = "4g",
    days_ago: float = 1,
    lon: float = LON,
    lat: float = LAT,
) -> None:
    """Raw samples from `users` distinct pseudonymous users, written straight to the collection."""
    at = datetime.now(UTC) - timedelta(days=days_ago)
    await db[SIGNAL_SAMPLES].insert_many(
        [
            {
                "_id": uuid.uuid4(),
                "user_hash": hashlib.sha256(f"u{n}".encode()).digest(),
                "recorded_at": at,
                "geom": {"type": "Point", "coordinates": [lon, lat]},
                "network_type": network,
                "signal_level": None,
                "carrier": None,
            }
            for n in range(users)
            for _ in range(per_user)
        ]
    )
