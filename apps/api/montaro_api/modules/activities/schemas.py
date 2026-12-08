"""Request and response models of the activities module."""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from montaro_api.core.visibility import Visibility

ActivityType = Literal[
    "hiking",
    "mtb",
    "bicycle",
    "running",
    "ski_touring",
    "snowshoe",
    "via_ferrata",
    "other",
]
Source = Literal[
    "recorded", "gpx", "fit", "tcx", "strava", "garmin", "suunto", "coros", "polar", "wahoo"
]
ElevationSource = Literal["dem", "gps"]

MAX_POINTS = 100_000
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Notes = Annotated[str, StringConstraints(max_length=5000)]

Lon = Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False)]
Lat = Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False)]
Elevation = Annotated[float, Field(ge=-1000, le=10000, allow_inf_nan=False)]
Accuracy = Annotated[float, Field(ge=0, allow_inf_nan=False)]
TimeMs = Annotated[int, Field(ge=0)]

# [lon, lat, ele_or_null, t_unix_ms, accuracy_m_or_null]
PointIn = tuple[Lon, Lat, Elevation | None, TimeMs, Accuracy | None]


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


class ActivityCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    client_id: uuid.UUID
    type: ActivityType
    name: Name
    started_at: Annotated[datetime, AfterValidator(_utc)]
    points: Annotated[list[PointIn], Field(max_length=MAX_POINTS)]
    plan_id: uuid.UUID | None = None
    trail_id: uuid.UUID | None = None
    visibility: Visibility = Visibility.PRIVATE


class ActivityPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Name | None = None
    type: ActivityType | None = None
    visibility: Visibility | None = None
    notes: Notes | None = None

    @model_validator(mode="after")
    def _no_null_for_required_fields(self) -> Self:
        for field in ("name", "type", "visibility"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class ActivitySummary(BaseModel):
    id: uuid.UUID
    name: str
    type: ActivityType
    started_at: datetime
    distance_m: float
    moving_time_s: int
    elapsed_time_s: int
    ascent_m: float | None
    descent_m: float | None
    max_ele_m: float | None
    visibility: Visibility
    source: Source


class LineStringGeometry(BaseModel):
    type: Literal["LineString"] = "LineString"
    coordinates: list[tuple[float, float]]


class Profile(BaseModel):
    distances_m: list[float]
    elevations_m: list[float | None]


class Split(BaseModel):
    km: int
    duration_s: int
    ascent_m: float | None


class TrailRef(BaseModel):
    slug: str
    name: str


class Activity(ActivitySummary):
    geometry: LineStringGeometry
    profile: Profile
    splits: list[Split]
    trail: TrailRef | None
    elevation_source: ElevationSource
    notes: str | None
