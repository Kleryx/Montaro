import uuid

from pydantic import BaseModel


class TrailRef(BaseModel):
    slug: str
    name: str


class ActivityRecords(BaseModel):
    """`trail` is null when the activity has no recognized trail (the other fields are then null)."""

    trail: TrailRef | None
    this_moving_time_s: int | None
    best_moving_time_s: int | None
    rank_among_own: int | None
    total_on_trail: int
    previous_best_s: int | None


class TrailRecord(BaseModel):
    trail: TrailRef
    type: str
    activity_id: uuid.UUID
    best_moving_time_s: int
    total_on_trail: int


class MyRecords(BaseModel):
    items: list[TrailRecord]
