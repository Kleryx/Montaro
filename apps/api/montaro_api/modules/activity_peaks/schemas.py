import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class PointGeometry(BaseModel):
    type: Literal["Point"] = "Point"
    coordinates: tuple[float, float]


class PeakPoi(BaseModel):
    id: uuid.UUID
    name: str
    ele_m: float | None
    geometry: PointGeometry


class ReachedPeak(BaseModel):
    poi: PeakPoi
    first_reached_at: datetime
    last_reached_at: datetime
    count: int


class ReachedPeaks(BaseModel):
    items: list[ReachedPeak]


class ActivityPeak(BaseModel):
    poi: PeakPoi
    reached_at: datetime


class ActivityPeaks(BaseModel):
    items: list[ActivityPeak]
