"""Helpers for the live share tests."""

from datetime import UTC, datetime, timedelta
from typing import Any

from httpx import AsyncClient

SHARES = "/api/v1/live-shares"
PUBLIC = "/api/v1/public/live-shares"


def position(
    minutes_ago: float = 0, lon: float = 25.46, lat: float = 45.40, **extra: Any
) -> dict[str, Any]:
    at = datetime.now(UTC) - timedelta(minutes=minutes_ago)
    return {
        "lon": lon, "lat": lat, "accuracy_m": 8.5, "recorded_at": at.isoformat(),
        "battery_pct": 80, **extra,
    }  # fmt: skip


async def start(client: AsyncClient, minutes: int = 120, **extra: Any) -> dict[str, Any]:
    response = await client.post(
        SHARES, json={"duration_minutes": minutes, "label": "Omu", **extra}
    )
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body
