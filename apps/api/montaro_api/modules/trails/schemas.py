"""Response models of the trails module."""

from typing import Any, Literal

from pydantic import BaseModel

Activity = Literal["hiking", "mtb", "bicycle", "running", "ski_touring", "snowshoe", "via_ferrata"]
SacScale = Literal["T1", "T2", "T3", "T4", "T5", "T6"]
MarkingShape = Literal["stripe", "cross", "triangle", "dot", "unknown"]
MarkingColor = Literal["red", "blue", "yellow", "other", "unknown"]
Sort = Literal["relevance", "length_asc", "length_desc", "ascent_asc", "ascent_desc", "distance"]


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
    is_loop: bool | None
    start: dict[str, Any] | None
    bbox: list[float] | None
    areas: list[AreaRef]
    status: Literal["active", "retired"]


class TrailPage(BaseModel):
    items: list[TrailSummary]
    next_cursor: str | None
    total_estimate: int
