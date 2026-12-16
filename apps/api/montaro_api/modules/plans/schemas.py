"""Request and response models of the plans module."""

import math
import uuid
from datetime import datetime
from typing import Annotated, Any, Literal, Self

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from montaro_api.modules.routing.schemas import LineStringGeometry, Profile, Waypoint

Visibility = Literal["private", "link"]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Description = Annotated[str, StringConstraints(max_length=2000)]

# What the user does on the trip (#1424). It is not the routing profile: several activities use
# the paths in the same way, and `profile` stays one of the four the routing service knows.
Activity = Literal[
    "hiking",
    "trekking",
    "via_ferrata",
    "mtb",
    "bicycle",
    "running",
    "nordic_walking",
    "ski_touring",
    "snowshoe",
    "photography",
]
# The walking-time model does not describe these, so their duration stays unknown.
UNTIMED_ACTIVITIES = frozenset({"via_ferrata", "ski_touring", "snowshoe"})

MAX_WAYPOINTS = 50
MAX_CAMPS = 30
MAX_GEAR = 100
MAX_GEOMETRY_POINTS = 20_000


class Night(BaseModel):
    """The user sleeps at this waypoint, so a day of the trip ends here (#1420)."""

    model_config = ConfigDict(extra="forbid")

    # Planned sleep, in minutes; null while the user has not chosen it, never 0 in its place.
    sleep_min: int | None = Field(default=None, ge=0, le=24 * 60)


class PlanWaypoint(Waypoint):
    night: Night | None = None


class Camp(Waypoint):
    """A place to camp, put by the user on the map (#1424); it is not a point of the route."""

    model_config = ConfigDict(extra="forbid")

    kind: Literal["tent", "refuge", "hut"]


class GearEntry(BaseModel):
    """A line of the packing checklist: an item of the app's catalogue (`key`) or the user's own
    (`name`)."""

    model_config = ConfigDict(extra="forbid")

    key: Annotated[str, StringConstraints(pattern=r"^[a-z][a-z_]{0,39}$")] | None = None
    name: (
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)] | None
    ) = None
    packed: bool = False

    @model_validator(mode="after")
    def _one_of(self) -> Self:
        if (self.key is None) == (self.name is None):
            raise ValueError("send exactly one of key and name")
        return self


class Trip(BaseModel):
    """The practical side of the trip (#1424). Times the user has not chosen are null."""

    model_config = ConfigDict(extra="forbid")

    departure_at: AwareDatetime | None = None
    return_at: AwareDatetime | None = None
    notes: Annotated[str, StringConstraints(max_length=2000)] = ""
    gear: list[GearEntry] = Field(default=[], max_length=MAX_GEAR)

    @model_validator(mode="after")
    def _return_after_departure(self) -> Self:
        if self.departure_at and self.return_at and self.return_at <= self.departure_at:
            raise ValueError("return_at must be after departure_at")
        return self


class GeometryIn(BaseModel):
    """A GeoJSON LineString with `[lon, lat]` or `[lon, lat, ele]` positions."""

    model_config = ConfigDict(extra="forbid")

    type: Literal["LineString"]
    coordinates: list[list[float]] = Field(min_length=2, max_length=MAX_GEOMETRY_POINTS)

    @field_validator("coordinates")
    @classmethod
    def _positions(cls, value: list[list[float]]) -> list[list[float]]:
        for position in value:
            if len(position) not in (2, 3) or not all(math.isfinite(v) for v in position):
                raise ValueError("a position is [lon, lat] or [lon, lat, ele]")
            if not (-180 <= position[0] <= 180 and -90 <= position[1] <= 90):
                raise ValueError("longitude or latitude out of range")
        return value


class PlanCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Name
    description: Description | None = None
    profile: Profile = "hiking"
    waypoints: list[PlanWaypoint] = Field(min_length=2, max_length=MAX_WAYPOINTS)
    geometry: GeometryIn | None = None
    visibility: Visibility = "private"
    activity: Activity | None = None
    trip: Trip | None = None
    camps: list[Camp] = Field(default=[], max_length=MAX_CAMPS)


class PlanPatch(BaseModel):
    """Partial update: only the fields that are sent change. `geometry: null` asks for a new
    route from the waypoints; `description: null` clears the description."""

    model_config = ConfigDict(extra="forbid")

    name: Name | None = None
    description: Description | None = None
    profile: Profile | None = None
    waypoints: list[PlanWaypoint] | None = Field(
        default=None, min_length=2, max_length=MAX_WAYPOINTS
    )
    geometry: GeometryIn | None = None
    visibility: Visibility | None = None
    activity: Activity | None = None
    trip: Trip | None = None
    camps: list[Camp] | None = Field(default=None, max_length=MAX_CAMPS)

    @model_validator(mode="after")
    def _no_null_for_required(self) -> Self:
        for field in ("name", "profile", "waypoints", "visibility", "camps"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class PlanStats(BaseModel):
    # Unknown (null) when the geometry has no elevations or no walking-time model; never 0.
    length_m: int
    ascent_m: int | None
    descent_m: int | None
    duration_s: int | None
    min_ele_m: int | None
    max_ele_m: int | None


class PlanSummary(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    profile: Profile
    # Null for plans saved before #1424: their activity is the profile.
    activity: Activity | None = None
    stats: PlanStats
    visibility: Visibility
    share_url: str | None
    created_at: datetime
    updated_at: datetime


class Plan(PlanSummary):
    waypoints: list[PlanWaypoint]
    geometry: LineStringGeometry
    trip: Trip | None = None
    camps: list[Camp] = []


class PlanPage(BaseModel):
    items: list[PlanSummary]
    next_cursor: str | None


def waypoint_dicts(points: list[PlanWaypoint]) -> list[dict[str, Any]]:
    """As stored: `night` only on the waypoints that have one."""
    return [
        {"lon": p.lon, "lat": p.lat} | ({"night": p.night.model_dump()} if p.night else {})
        for p in points
    ]


# --- sharing (#1243) ---------------------------------------------------------------------------


class PersonOut(BaseModel):
    """An account the plan can be shared with: name and avatar only, never the e-mail."""

    id: uuid.UUID
    display_name: str
    avatar: str | None = None


class LinkOut(BaseModel):
    active: bool
    # Only in the answer that starts the link: the server keeps a hash and cannot show it again.
    url: str | None
    expires_at: datetime | None


class SharedWith(BaseModel):
    people: list[PersonOut]
    link: LinkOut


class ShareIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    recipient_id: uuid.UUID


class LinkIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expires_in_days: int = Field(default=7, ge=1, le=30)


class ReceivedPlan(BaseModel):
    plan: PlanSummary
    from_user: PersonOut | None
    shared_at: datetime


class ReceivedList(BaseModel):
    items: list[ReceivedPlan]


class PeopleList(BaseModel):
    items: list[PersonOut]


class PublicPlan(BaseModel):
    """What the public page of a link shows. No owner, no e-mail, no ids."""

    name: str
    description: str | None
    profile: Profile
    activity: Activity | None = None
    stats: PlanStats
    waypoints: list[Waypoint]
    geometry: LineStringGeometry
    created_at: datetime
    updated_at: datetime
    expires_at: datetime
