"""Request and response models of the groups module."""

import math
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from montaro_api.modules.entitlements.schemas import PlanBadge
from montaro_api.modules.groups.schema import MAX_CHECKPOINTS, MAX_MEMBERS
from montaro_api.modules.plans.schemas import PlanSummary
from montaro_api.modules.trails.schemas import TrailSummary

Role = Literal["organizer", "guide", "member"]
Rsvp = Literal["going", "maybe", "not_going"]
GroupName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Notes = Annotated[str, StringConstraints(max_length=2000)]
Label = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]
CheckpointName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
]


def aware(value: datetime) -> datetime:
    """Naive timestamps are read as UTC; every timestamp is kept in UTC."""
    return (value if value.tzinfo else value.replace(tzinfo=UTC)).astimezone(UTC)


class MeetingPoint(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lon: float = Field(ge=-180, le=180)
    lat: float = Field(ge=-90, le=90)
    label: Label | None = None

    @field_validator("lon", "lat")
    @classmethod
    def _finite(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("not a finite number")
        return value


class GroupCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: GroupName
    plan_id: uuid.UUID | None = None
    trail_id: uuid.UUID | None = None
    start_at: datetime
    meeting_point: MeetingPoint | None = None
    notes: Notes | None = None

    @field_validator("start_at")
    @classmethod
    def _utc(cls, value: datetime) -> datetime:
        return aware(value)


class GroupPatch(BaseModel):
    """Partial update: only the fields that are sent change; `null` clears `plan_id`,
    `trail_id`, `meeting_point` and `notes`."""

    model_config = ConfigDict(extra="forbid")

    name: GroupName | None = None
    plan_id: uuid.UUID | None = None
    trail_id: uuid.UUID | None = None
    start_at: datetime | None = None
    meeting_point: MeetingPoint | None = None
    notes: Notes | None = None

    @field_validator("start_at")
    @classmethod
    def _utc(cls, value: datetime | None) -> datetime | None:
        return None if value is None else aware(value)

    @model_validator(mode="after")
    def _no_null_for_required(self) -> Self:
        for field in ("name", "start_at"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class Member(BaseModel):
    """Only the display name of a member is shown to the others."""

    user_id: uuid.UUID
    display_name: str
    # Only when the member chose to show it to others.
    badge: PlanBadge | None = None
    role: Role
    rsvp: Rsvp | None  # null: has not answered yet


class Checkpoint(BaseModel):
    id: uuid.UUID
    name: str
    lon: float
    lat: float
    order: int


class Group(BaseModel):
    id: uuid.UUID
    name: str
    start_at: datetime
    meeting_point: MeetingPoint | None
    notes: str | None
    plan: PlanSummary | None
    trail: TrailSummary | None
    members: list[Member]
    checkpoints: list[Checkpoint]


class GroupPage(BaseModel):
    items: list[Group]
    next_cursor: str | None


class InviteCreated(BaseModel):
    invite_url: str
    expires_at: datetime


class JoinRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: Annotated[str, StringConstraints(min_length=1, max_length=200)]


class RsvpIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Rsvp


class CheckpointIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: CheckpointName
    lon: float = Field(ge=-180, le=180)
    lat: float = Field(ge=-90, le=90)


class CheckpointsIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    checkpoints: list[CheckpointIn] = Field(max_length=MAX_CHECKPOINTS)


class RollCallIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    checkpoint_id: uuid.UUID
    taken_at: datetime
    present_user_ids: list[uuid.UUID] = Field(default_factory=list, max_length=MAX_MEMBERS)
    absent_user_ids: list[uuid.UUID] = Field(default_factory=list, max_length=MAX_MEMBERS)

    @field_validator("taken_at")
    @classmethod
    def _utc(cls, value: datetime) -> datetime:
        return aware(value)


class RollCall(BaseModel):
    id: uuid.UUID
    checkpoint_id: uuid.UUID
    taken_at: datetime
    present_user_ids: list[uuid.UUID]
    absent_user_ids: list[uuid.UUID]
