"""Request and response models of trip plans."""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints, model_validator

Status = Literal[
    "pending_contact_confirmation",
    "active",
    "contact_declined",
    "completed",
    "cancelled",
    "overdue_notified",
]
ContactName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


def aware(value: datetime) -> datetime:
    """Naive timestamps are read as UTC."""
    return value if value.tzinfo else value.replace(tzinfo=UTC)


class ContactIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: ContactName
    email: EmailStr


class TripPlanCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    plan_id: uuid.UUID | None = None
    trail_id: uuid.UUID | None = None
    start_at: datetime
    expected_return_at: datetime
    contact: ContactIn
    notes: Annotated[str, Field(max_length=500)] = ""
    # Optional: the token of a live share of the user (#45). Only a hash of it is stored by the
    # live share module, so this is the only way to put its link in the overdue e-mail. The user
    # chooses to hand it over; it is used only if that share is still active.
    live_share_token: Annotated[str, Field(min_length=1, max_length=200)] | None = None

    @model_validator(mode="after")
    def _exactly_one_target(self) -> Self:
        if (self.plan_id is None) == (self.trail_id is None):
            raise ValueError("exactly one of plan_id and trail_id is required")
        return self


class TripPlanCreated(BaseModel):
    id: uuid.UUID
    status: Literal["pending_contact_confirmation"] = "pending_contact_confirmation"


class ExtendIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_return_at: datetime


class TokenIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: Annotated[str, Field(min_length=1, max_length=200)]


class ContactOut(BaseModel):
    name: str
    email: str


class TripPlanOut(BaseModel):
    id: uuid.UUID
    plan_id: uuid.UUID | None
    trail_id: uuid.UUID | None
    start_at: datetime
    expected_return_at: datetime
    contact: ContactOut
    notes: str
    status: Status
    created_at: datetime


class TripPlanList(BaseModel):
    items: list[TripPlanOut]


class StatusOut(BaseModel):
    status: Status
