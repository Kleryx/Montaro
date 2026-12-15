"""Request and response models of the events module."""

import uuid
from datetime import date, datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field

Kind = Literal["march", "tour", "meetup", "cleanup", "other"]
Status = Literal["pending", "approved", "rejected"]


class EventIn(BaseModel):
    title: Annotated[str, Field(min_length=1, max_length=120)]
    kind: Kind
    starts_on: date
    ends_on: date | None = None
    place_name: Annotated[str, Field(min_length=1, max_length=120)]
    geometry: dict[str, Any]
    organizer_name: Annotated[str, Field(min_length=1, max_length=120)]
    official_url: Annotated[str, Field(min_length=1, max_length=500)]
    description: Annotated[str | None, Field(max_length=1000)] = None


class PublicEvent(BaseModel):
    """What everybody sees: never the proposer, the status or the admins' note."""

    id: uuid.UUID
    title: str
    kind: Kind
    starts_on: date
    ends_on: date | None
    place_name: str
    geometry: dict[str, Any]
    organizer_name: str
    official_url: str
    description: str | None


class PublicEventList(BaseModel):
    items: list[PublicEvent]


class SubmittedEvent(PublicEvent):
    """The answer to a proposal: the event waits for an admin, so it says so."""

    status: Status
    created_at: datetime


class AdminEvent(PublicEvent):
    status: Status
    note: str | None
    created_at: datetime
    updated_at: datetime


class AdminEventList(BaseModel):
    items: list[AdminEvent]


class StatusPatch(BaseModel):
    status: Status
    note: Annotated[str | None, Field(max_length=500)] = None
