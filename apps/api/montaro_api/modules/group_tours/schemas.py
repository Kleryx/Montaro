"""Request and response models of the public group tours."""

import math
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from montaro_api.core.pagination import Page
from montaro_api.modules.photos.schemas import Cover
from montaro_api.modules.group_tours.schema import MAX_INCLUDED, MAX_MESSAGE, MAX_SEATS, MIN_SEATS

Difficulty = Literal["easy", "moderate", "demanding"]
Level = Literal["beginner", "intermediate", "experienced"]
Status = Literal["draft", "published", "cancelled", "hidden"]
SeatStatus = Literal["pending", "confirmed", "declined"]
Language = Literal["ro", "en", "hu", "de", "fr", "it", "es"]
Reason = Literal["spam", "offensive", "dangerous", "personal_data", "other"]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Label = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]
Gear = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)]
Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]
Included = Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_INCLUDED)]


class Place(BaseModel):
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


class Cost(BaseModel):
    model_config = ConfigDict(extra="forbid")

    amount: float = Field(ge=0, le=100000)
    currency: Literal["RON", "EUR"] = "RON"

    @field_validator("amount")
    @classmethod
    def _finite(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("not a finite number")
        return round(value, 2)


class TourCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Title
    # Exactly one of the two: a trail of Muntaro or a plan of the guide from the planner.
    trail_id: uuid.UUID | None = None
    plan_id: uuid.UUID | None = None
    start_at: datetime
    meeting_point: Place
    difficulty: Difficulty
    required_level: Level
    language: Language
    capacity: int = Field(ge=MIN_SEATS, le=MAX_SEATS)
    # Price per person, paid to the guide directly; amount 0 means free.
    cost: Cost
    included: Included | None = None
    gear: Gear | None = None
    description: Description | None = None
    # A tour is seen by others only when the organizer publishes it.
    publish: bool = False

    @field_validator("start_at")
    @classmethod
    def _utc(cls, value: datetime) -> datetime:
        return (value if value.tzinfo else value.replace(tzinfo=UTC)).astimezone(UTC)


class JoinIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    level: Level


class MessageIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_MESSAGE)]


class ReportIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: Reason
    text: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] | None = None


class Person(BaseModel):
    id: uuid.UUID
    display_name: str
    # The picture the person chose (one of Muntaro's avatars); none shows the first letter.
    avatar: str | None = None


class TrailRef(BaseModel):
    id: uuid.UUID
    name: str
    # For the card and the map of the tours list: what the trail page shows first, and its line
    # simplified to ~30 m (lon, lat pairs per part), so the list draws every route in one request.
    slug: str | None = None
    length_m: int | None = None
    ascent_m: float | None = None
    duration_s: int | None = None
    line: list[list[list[float]]] | None = None
    cover: Cover | None = None


class PlanRef(BaseModel):
    """Only the name of the plan is public: its route stays the guide's."""

    id: uuid.UUID
    name: str


class GuideStatus(BaseModel):
    """Whether the caller may create tours (an approved, verified guide application)."""

    verified: bool
    verified_at: datetime | None = None


class Participant(BaseModel):
    """Seen by the organizer only: a display name and the level the person declared."""

    user_id: uuid.UUID
    display_name: str
    level: Level
    status: SeatStatus
    joined_at: datetime


class Tour(BaseModel):
    id: uuid.UUID
    title: str
    organizer: Person
    # The date the guide's verification was approved, `None` when it is not (any more).
    guide_verified_at: datetime | None = None
    trail: TrailRef | None
    plan: PlanRef | None = None
    start_at: datetime
    meeting_point: Place
    difficulty: Difficulty
    required_level: Level | None = None
    language: Language | None = None
    capacity: int
    participant_count: int
    seats_left: int
    cost: Cost | None
    included: str | None = None
    gear: str | None
    description: str | None
    status: Status
    is_organizer: bool
    # `joined` is a confirmed seat; `my_status` is the state of the request, if any.
    joined: bool
    my_status: SeatStatus | None = None
    my_level: Level | None
    # Only for the organizer; `None` for everyone else.
    participants: list[Participant] | None = None
    pending_count: int | None = None
    levels: dict[str, int] | None = None


class TourPage(Page[Tour]):
    pass


class Message(BaseModel):
    id: uuid.UUID
    author: Person
    text: str
    created_at: datetime
    mine: bool


class MessagePage(BaseModel):
    items: list[Message]
    next_cursor: str | None = None


class ReportItem(BaseModel):
    id: uuid.UUID
    target_type: Literal["tour", "message"]
    target_id: uuid.UUID
    tour_id: uuid.UUID
    reason: Reason
    text: str | None
    preview: str
    target_status: str
    reports: int
    created_at: datetime


class ReportPage(BaseModel):
    items: list[ReportItem]


class DecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_type: Literal["tour", "message"]
    target_id: uuid.UUID
    action: Literal["restore", "hide", "delete"]
