"""Request and response models of the trips module."""

import uuid
from datetime import date
from typing import Annotated, Literal, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from montaro_api.modules.plans.schemas import PlanSummary
from montaro_api.modules.trails.schemas import TrailSummary
from montaro_api.modules.trips.schema import MAX_DAYS

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Notes = Annotated[str, StringConstraints(max_length=1000)]


class DayIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    day_number: int = Field(ge=1, le=MAX_DAYS)
    plan_id: uuid.UUID | None = None
    trail_id: uuid.UUID | None = None
    overnight_poi_id: uuid.UUID | None = None
    notes: Notes | None = None

    @model_validator(mode="after")
    def _exactly_one_item(self) -> Self:
        if (self.plan_id is None) == (self.trail_id is None):
            raise ValueError("a day has exactly one of plan_id and trail_id")
        return self


def _check_days(days: list[DayIn]) -> list[DayIn]:
    if sorted(d.day_number for d in days) != list(range(1, len(days) + 1)):
        raise ValueError("day_number must be 1, 2, 3, ... without gaps or repeats")
    return days


class TripCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Name
    start_date: date | None = None
    days: list[DayIn] = Field(min_length=1, max_length=MAX_DAYS)

    @model_validator(mode="after")
    def _day_numbers(self) -> Self:
        _check_days(self.days)
        return self


class TripPatch(BaseModel):
    """Partial update: only the fields that are sent change. `days` replaces all the days;
    `start_date: null` clears the date."""

    model_config = ConfigDict(extra="forbid")

    name: Name | None = None
    start_date: date | None = None
    days: list[DayIn] | None = Field(default=None, min_length=1, max_length=MAX_DAYS)

    @model_validator(mode="after")
    def _valid(self) -> Self:
        for field in ("name", "days"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        if self.days is not None:
            _check_days(self.days)
        return self


class OvernightPoi(BaseModel):
    id: str
    name: str | None
    category: str


class Stats(BaseModel):
    """Any value is `null` (unknown) when the plan or trail has no figure for it; never 0."""

    length_m: int | None
    ascent_m: int | None
    descent_m: int | None
    duration_s: int | None


class Day(BaseModel):
    day_number: int
    plan: PlanSummary | None
    trail: TrailSummary | None
    overnight_poi: OvernightPoi | None
    stats: Stats | None
    notes: str | None


class TripWarning(BaseModel):
    code: Literal["day_not_connected"]
    day_number: int
    gap_m: int


class Trip(BaseModel):
    id: uuid.UUID
    name: str
    start_date: date | None
    days: list[Day]
    totals: Stats
    warnings: list[TripWarning]


class TripPage(BaseModel):
    items: list[Trip]
    next_cursor: str | None


class OvernightSuggestion(BaseModel):
    """A hut, shelter or camp site near the end of a day. `ele_m` is `null` when OSM has none."""

    id: str
    name: str | None
    category: str
    distance_m: int
    ele_m: int | None


class OvernightSuggestions(BaseModel):
    day_number: int
    items: list[OvernightSuggestion]


class SplitRequest(BaseModel):
    """Exactly one of `plan_id` and `trail_id`; `target_hours` is the wanted walking time of a
    day, between 4 and 9."""

    model_config = ConfigDict(extra="forbid")

    plan_id: uuid.UUID | None = None
    trail_id: uuid.UUID | None = None
    target_hours: float = Field(ge=4, le=9)

    @model_validator(mode="after")
    def _exactly_one_source(self) -> Self:
        if (self.plan_id is None) == (self.trail_id is None):
            raise ValueError("exactly one of plan_id and trail_id is needed")
        return self


class SplitDay(BaseModel):
    day_number: int
    length_m: int
    ascent_m: int
    descent_m: int
    duration_s: int
    end_distance_m: int
    overnight_poi: OvernightPoi | None
    """GeoJSON positions `[lon, lat, ele]` of the day, so that the client can save it as a plan."""
    geometry: list[list[float]]


class SplitProposal(BaseModel):
    days: list[SplitDay]
