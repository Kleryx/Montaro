"""Response and request models of the summit ascents."""

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field

Status = Literal["proposed", "approved", "rejected"]


class Leg(BaseModel):
    trail_id: uuid.UUID
    name: str | None
    slug: str | None
    marking: dict[str, Any] | None
    length_m: int


class Start(BaseModel):
    kind: Literal["hut", "trailhead"]
    name: str | None
    poi_id: uuid.UUID | None
    point: dict[str, Any]


class Profile(BaseModel):
    distances_m: list[float]
    elevations_m: list[float | None]


class SummitRouteSummary(BaseModel):
    id: uuid.UUID
    peak_id: uuid.UUID
    peak_name: str | None
    peak_ele_m: float | None
    start: Start
    length_m: int
    ascent_m: int | None
    descent_m: int | None
    duration_s: int | None
    duration_down_s: int | None
    max_sac: str | None
    legs: list[Leg]
    status: Status
    review_note: str | None
    reviewed_at: datetime | None
    generated_at: datetime


class SummitRoute(SummitRouteSummary):
    geom: dict[str, Any]
    profile: Profile | None


class SummitRouteList(BaseModel):
    items: list[SummitRouteSummary]
    counts: dict[str, int]


class PeakSummitRoutes(BaseModel):
    items: list[SummitRoute]


class ReviewIn(BaseModel):
    decision: Status
    note: Annotated[str, Field(max_length=1000)] | None = None


class SummitRouteSearch(BaseModel):
    items: list[SummitRouteSummary]
