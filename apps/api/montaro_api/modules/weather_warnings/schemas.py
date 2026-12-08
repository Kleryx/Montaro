"""Response of `GET /api/v1/trails/{slug}/weather-warnings`."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class WarningOut(BaseModel):
    event: str
    level: Literal["yellow", "orange", "red"]
    onset: datetime | None
    expires: datetime | None
    description: str | None
    area_desc: str | None
    source: str
    url: str | None


class TrailWeatherWarnings(BaseModel):
    items: list[WarningOut]
