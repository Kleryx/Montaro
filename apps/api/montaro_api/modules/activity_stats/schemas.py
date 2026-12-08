from typing import Any, Literal

from pydantic import BaseModel

Period = Literal["week", "month", "year"]


class Totals(BaseModel):
    count: int
    distance_m: float
    moving_time_s: int
    ascent_m: float


class Bucket(Totals):
    start: str


class Stats(BaseModel):
    period: Period
    buckets: list[Bucket]
    totals: Totals


class TrackCollection(BaseModel):
    type: Literal["FeatureCollection"] = "FeatureCollection"
    features: list[dict[str, Any]]
    truncated: bool
