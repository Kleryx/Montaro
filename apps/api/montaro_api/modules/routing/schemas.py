"""Request and response bodies of `POST /api/v1/routing/route`."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Profile = Literal["hiking", "mtb", "bicycle", "running"]
SurfaceType = Literal["paved", "unpaved", "path", "unknown"]


class Waypoint(BaseModel):
    lon: float = Field(ge=-180, le=180)
    lat: float = Field(ge=-90, le=90)


class RouteOptions(BaseModel):
    prefer_marked: bool = True
    avoid_roads: bool = True


class RouteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # The upper limit (50) is checked in the service: it has its own error code.
    waypoints: list[Waypoint] = Field(min_length=2)
    profile: Profile = "hiking"
    options: RouteOptions = Field(default_factory=RouteOptions)


class LineStringGeometry(BaseModel):
    type: Literal["LineString"] = "LineString"
    coordinates: list[list[float]]


class SnappedWaypoint(BaseModel):
    lon: float
    lat: float
    snap_distance_m: int


class RouteStats(BaseModel):
    length_m: int
    # Unknown (null) when the route has no elevations; never 0 in their place.
    ascent_m: int | None
    descent_m: int | None
    duration_s: int | None
    min_ele_m: int | None
    max_ele_m: int | None


class Leg(BaseModel):
    length_m: int
    duration_s: int | None
    # Of this leg only (#1420); unknown (null) when the route has no elevations.
    ascent_m: int | None = None
    descent_m: int | None = None


class SurfaceShare(BaseModel):
    type: SurfaceType
    length_m: int


class SacShare(BaseModel):
    value: str  # T1..T6 or "unknown"
    length_m: int


class RouteMarking(BaseModel):
    shape: str
    color: str


class TrailUsed(BaseModel):
    slug: str
    name: str | None
    marking: RouteMarking
    length_m: int


class RouteResponse(BaseModel):
    geometry: LineStringGeometry
    waypoints_snapped: list[SnappedWaypoint]
    stats: RouteStats
    legs: list[Leg]
    surfaces: list[SurfaceShare]
    sac_scale: list[SacShare]
    trails_used: list[TrailUsed]
    attribution: list[str]
