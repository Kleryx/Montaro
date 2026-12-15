"""Response models of the trails module."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel

from montaro_api.modules.photos.schemas import Cover

Activity = Literal["hiking", "mtb", "bicycle", "running", "ski_touring", "snowshoe", "via_ferrata"]
SacScale = Literal["T1", "T2", "T3", "T4", "T5", "T6"]
MarkingShape = Literal["stripe", "cross", "triangle", "dot", "unknown"]
MarkingColor = Literal["red", "blue", "yellow", "other", "unknown"]
DogFilter = Literal["allowed"]
DogPolicy = Literal["allowed", "leashed", "forbidden", "unknown"]
Sort = Literal[
    "relevance",
    "length_asc",
    "length_desc",
    "ascent_asc",
    "ascent_desc",
    "duration_asc",
    "duration_desc",
    "popularity",
    "distance",
]


class Marking(BaseModel):
    shape: str
    color: str
    raw: str | None = None


class AreaRef(BaseModel):
    id: str
    kind: str
    name: str | None


class TrailSummary(BaseModel):
    id: str
    slug: str
    name: str
    from_name: str | None
    to_name: str | None
    ref: str | None
    activity: str
    marking: Marking | None
    length_m: int | None
    ascent_m: int | None
    descent_m: int | None
    duration_s: int | None
    effort: int | None
    sac_scale_max: str | None
    dog_policy: DogPolicy
    is_loop: bool | None
    start: dict[str, Any] | None
    bbox: list[float] | None
    areas: list[AreaRef]
    status: Literal["active", "retired"]
    # The cover photo (#638); `None` when the trail has no visible photo.
    cover: Cover | None = None


class TrailPage(BaseModel):
    items: list[TrailSummary]
    next_cursor: str | None
    total_estimate: int


class MassifCount(BaseModel):
    id: str
    name: str
    trail_count: int
    # The path segment of the massif's page (`/trails/massif/{slug}`), #1035.
    slug: str | None = None


class MassifHut(BaseModel):
    id: str
    category: str
    name: str | None
    ele_m: int | None
    geometry: dict[str, Any]


class MassifDetail(BaseModel):
    """What the massif page is made of; `None` means unknown, never 0."""

    id: str
    slug: str
    name: str
    bbox: list[float] | None
    trail_count: int
    max_ele_m: int | None
    huts: list[MassifHut]


class MassifList(BaseModel):
    items: list[MassifCount]


class Gaps(BaseModel):
    count: int
    length_m: int


class TrailPoi(BaseModel):
    id: str
    category: str
    name: str | None
    ele_m: int | None
    distance_along_m: int
    distance_from_trail_m: int
    geometry: dict[str, Any]


class TrailSegment(BaseModel):
    """The stretch between two consecutive places of the trail (start, POIs, end), in the trail's
    direction. `duration_s` walks it forward, `duration_reverse_s` the other way (DIN 33466,
    scaled to the trail's total). Without elevation data the times are `None` and
    `unknown_reason` says why."""

    from_m: int
    to_m: int
    length_m: int
    ascent_m: int | None
    descent_m: int | None
    duration_s: int | None
    duration_reverse_s: int | None
    unknown_reason: Literal["missing_profile", "missing_elevation"] | None


class StageRef(BaseModel):
    slug: str
    name: str
    stage_number: int | None
    length_m: int | None


class ParentRef(BaseModel):
    slug: str
    name: str


class TrailSource(BaseModel):
    type: Literal["osm"]
    osm_type: str
    osm_id: int
    osm_url: str
    osm_timestamp: datetime | None
    imported_at: datetime | None


class LengthByValue(BaseModel):
    """Length of the trail's sections that share one tag value; `unknown` = no tag."""

    value: str
    length_m: int


class Accessibility(BaseModel):
    """What OpenStreetMap says about the trail for people with reduced mobility."""

    wheelchair: Literal["yes", "limited", "no", "unknown"]
    surfaces: list[LengthByValue]
    smoothness: list[LengthByValue]
    max_incline_pct: float | None
    has_steps: bool | None


class TrailDetail(TrailSummary):
    description: str | None
    website: str | None
    operator: str | None
    network: Literal["iwn", "nwn", "rwn", "lwn"] | None
    min_ele_m: int | None
    max_ele_m: int | None
    duration_reverse_s: int | None
    duration_running_s: int | None
    direction_confidence: Literal["high", "low", "unknown"]
    osm_direction_reversed: bool
    gaps: Gaps
    accessibility: Accessibility
    geometry: dict[str, Any] | None
    pois: list[TrailPoi]
    segments: list[TrailSegment]
    stages: list[StageRef]
    parent: ParentRef | None
    source: TrailSource
    attribution: list[str]
    tags: dict[str, Any]
