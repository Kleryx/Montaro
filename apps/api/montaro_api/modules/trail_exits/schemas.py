"""Response bodies of `GET /api/v1/trails/{slug}/exits`."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from montaro_api.modules.routing.schemas import LineStringGeometry

ExitCategory = Literal["place", "alpine_hut", "road"]


class ExitTarget(BaseModel):
    name: str | None  # null = unknown
    category: ExitCategory


class TrailExit(BaseModel):
    at_distance_m: int
    to: ExitTarget
    length_m: int
    duration_s: int | None
    ascent_m: int | None
    geometry: LineStringGeometry


class TrailExits(BaseModel):
    computed_at: datetime
    items: list[TrailExit]
    notice: Literal["computed_unverified"] = "computed_unverified"


class Computing(BaseModel):
    status: Literal["computing"] = "computing"
