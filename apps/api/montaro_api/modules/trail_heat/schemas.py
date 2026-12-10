"""Response models of the trail heat layer."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel

Level = Literal["low", "medium", "high"]


class HeatSegment(BaseModel):
    level: Level
    geometry: dict[str, Any]


class TrailHeatOut(BaseModel):
    # The anonymity threshold, so the legend states the real number.
    min_users: int
    # `null` while the job has never run: the layer is then empty, not "no one walks here".
    computed_at: datetime | None
    items: list[HeatSegment]
