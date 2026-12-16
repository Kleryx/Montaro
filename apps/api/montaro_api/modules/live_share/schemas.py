"""Request and response models of live sharing."""

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field


class ShareCreate(BaseModel):
    duration_minutes: Annotated[int, Field(ge=60, le=1440)]
    plan_id: uuid.UUID | None = None
    label: Annotated[str, Field(max_length=60)] = ""


class ShareCreated(BaseModel):
    id: uuid.UUID
    token: str
    share_url: str
    expires_at: datetime
    status: Literal["active"] = "active"


class ShareOut(BaseModel):
    id: uuid.UUID
    label: str
    plan_id: uuid.UUID | None
    created_at: datetime
    expires_at: datetime
    ended_at: datetime | None
    status: Literal["active", "ended", "expired"]


class ShareList(BaseModel):
    items: list[ShareOut]


class PositionIn(BaseModel):
    lon: Annotated[float, Field(ge=-180, le=180)]
    lat: Annotated[float, Field(ge=-90, le=90)]
    accuracy_m: Annotated[float, Field(ge=0, le=100_000)]
    recorded_at: datetime
    battery_pct: Annotated[int, Field(ge=0, le=100)] | None = None


class PositionsIn(BaseModel):
    positions: Annotated[list[PositionIn], Field(min_length=1, max_length=100)]


class PositionOut(BaseModel):
    lon: float
    lat: float
    accuracy_m: float
    recorded_at: datetime
    battery_pct: int | None


class LiveLink(BaseModel):
    """The person's fixed tracking link (#1289); the same for every share until regenerated."""

    code: str
    url: str


class PublicShare(BaseModel):
    """`not_sharing`: a fixed link whose owner shares nothing right now; then nothing else is said
    (no label, no position, no track, no time)."""

    label: str
    status: Literal["active", "ended", "expired", "not_sharing"]
    expires_at: datetime | None
    last_position: PositionOut | None
    track: dict[str, Any] | None
    plan: dict[str, Any] | None
