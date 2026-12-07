"""Response models of the trail profile."""

from typing import Literal

from pydantic import BaseModel

Direction = Literal["forward", "reverse"]


class Part(BaseModel):
    start_index: int
    end_index: int


class SteepSection(BaseModel):
    start_m: float
    end_m: float
    grade_pct: float


class TrailProfile(BaseModel):
    direction: Direction
    sample_interval_m: int
    distances_m: list[float]
    elevations_m: list[float | None]
    parts: list[Part]
    ascent_m: int | None
    descent_m: int | None
    steepest: list[SteepSection]
