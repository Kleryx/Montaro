"""Helpers for the weather tests: saved provider responses and a fake provider."""

import json
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

from montaro_api.modules.weather.models import Daily, Forecast, Hourly, ProviderInfo
from montaro_api.modules.weather.providers import (
    NotModifiedError,
    ProviderError,
    ProviderQuotaError,
)

FIXTURES = Path(__file__).parent / "fixtures"
DAY = date(2026, 12, 8)
NOW = datetime(2026, 12, 8, 10, 0, tzinfo=UTC)  # 12:00 in Romania


def fixture(name: str) -> dict[str, Any]:
    data: dict[str, Any] = json.loads((FIXTURES / name).read_text(encoding="utf-8"))
    return data


class FakeProvider:
    """Counts calls; `behaviour` decides each answer: a Forecast or an exception to raise."""

    info = ProviderInfo(id="fake", name="Fake", attribution="Fake data", url="https://fake.example")

    def __init__(self, *answers: Forecast | Exception) -> None:
        self.answers = list(answers)
        self.calls: list[dict[str, Any]] = []

    async def forecast(
        self,
        lat: float,
        lon: float,
        ele_m: float | None,
        start_date: date,
        days: int,
        *,
        if_modified_since: str | None = None,
    ) -> Forecast:
        self.calls.append(
            {"lat": lat, "lon": lon, "ele_m": ele_m, "date": start_date, "ims": if_modified_since}
        )
        answer = self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]
        if isinstance(answer, Exception):
            raise answer
        return answer


def forecast_of(temp: float = -2.5, **fields: Any) -> Forecast:
    return Forecast(
        provider=FakeProvider.info,
        generated_at=None,
        hourly=[Hourly(time=datetime(2026, 12, 8, 12, tzinfo=UTC), temperature_c=temp)],
        daily=[Daily(date=DAY)],
        **fields,
    )


__all__ = [
    "DAY", "NOW", "FakeProvider", "NotModifiedError", "ProviderError", "ProviderQuotaError",
    "fixture", "forecast_of",
]  # fmt: skip
