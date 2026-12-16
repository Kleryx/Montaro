"""Request and response models of the tour partners and "Thank you, hiker" (#1340)."""

import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from montaro_api.core.pagination import Page
from montaro_api.modules.community.partners_schema import (
    MAX_ENTRY_PHOTOS,
    MAX_MEETING_PLACE,
    MAX_NOTE_TEXT,
    MAX_REQUEST_MESSAGE,
    MAX_SPOTS,
    MAX_TOUR_TEXT,
)
from montaro_api.modules.community.schemas import Author, PostPhoto, PostPhotoIn

TourLevel = Literal["easy", "moderate", "demanding"]
TourVisibility = Literal["public", "followers"]
TourStatus = Literal["open", "closed", "cancelled"]
RequestStatus = Literal["pending", "accepted", "declined", "withdrawn"]
TourScope = Literal["open", "mine"]

TourText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_TOUR_TEXT)]
MeetingPlace = Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_MEETING_PLACE)]
RequestMessage = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=MAX_REQUEST_MESSAGE)
]
NoteText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_NOTE_TEXT)]


class TourCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    trail_id: uuid.UUID
    day: date
    level: TourLevel
    spots: int = Field(ge=1, le=MAX_SPOTS)
    text: TourText = ""
    meeting_place: MeetingPlace | None = None
    # Private until chosen: the post reaches the people who follow the author.
    visibility: TourVisibility = "followers"


class TourPatch(BaseModel):
    """What the author can change. The trail cannot change; to meet elsewhere, make a new post."""

    model_config = ConfigDict(extra="forbid")

    day: date | None = None
    level: TourLevel | None = None
    spots: int | None = Field(default=None, ge=1, le=MAX_SPOTS)
    text: TourText | None = None
    meeting_place: MeetingPlace | None = None
    visibility: TourVisibility | None = None
    status: Literal["open", "closed", "cancelled"] | None = None
    journal_enabled: bool | None = None


class TrailRef(BaseModel):
    id: uuid.UUID
    name: str | None
    slug: str | None


class MyRequest(BaseModel):
    id: uuid.UUID
    status: RequestStatus
    message: str | None
    created_at: datetime


class Participant(BaseModel):
    user: Author
    is_author: bool


class Tour(BaseModel):
    """`meeting_place` is `null` for everybody except the author and the accepted people;
    `meeting_place_set` says whether the author wrote one. `participants` is the same: the other
    people see only `accepted_count`."""

    id: uuid.UUID
    author: Author
    trail: TrailRef
    county_id: uuid.UUID | None
    day: date
    level: TourLevel
    spots: int
    accepted_count: int
    spots_left: int
    text: str
    visibility: TourVisibility
    status: TourStatus
    # `true` when the day passed or the places are taken: no new requests.
    closed_to_requests: bool
    moderation_status: Literal["visible", "hidden"]
    journal_enabled: bool
    is_author: bool
    is_participant: bool
    meeting_place: str | None
    meeting_place_set: bool
    participants: list[Participant] | None
    my_request: MyRequest | None
    created_at: datetime
    updated_at: datetime


class TourPage(Page[Tour]):
    pass


class JoinRequestIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: RequestMessage = ""


class DecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["accepted", "declined"]


class JoinRequest(BaseModel):
    id: uuid.UUID
    tour_id: uuid.UUID
    user: Author
    message: str | None
    status: RequestStatus
    created_at: datetime
    updated_at: datetime


class JoinRequestPage(Page[JoinRequest]):
    pass


class JournalEntryIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: NoteText = ""
    # Photos uploaded first with `POST /community/photo-uploads`.
    photos: list[PostPhotoIn] = Field(default_factory=list, max_length=MAX_ENTRY_PHOTOS)


class JournalEntry(BaseModel):
    id: uuid.UUID
    tour_id: uuid.UUID
    author: Author
    text: str
    photos: list[PostPhoto]
    mine: bool
    created_at: datetime


class JournalPage(Page[JournalEntry]):
    pass


ReportKind = Literal["trail", "marking"]


class ThanksIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    report_id: uuid.UUID
    kind: ReportKind = "trail"


class ThanksState(BaseModel):
    report_id: uuid.UUID
    thanked: bool


class ThanksStatus(BaseModel):
    """For one report the caller sees: whether they thanked it, and whether it is their own
    (a person cannot thank themselves). No count per report is ever shown."""

    report_id: uuid.UUID
    thanked: bool
    own: bool


class ThanksStatusList(BaseModel):
    items: list[ThanksStatus]


class ThanksMine(BaseModel):
    received: int
    show_on_profile: bool


class ThanksSettingsIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    show_on_profile: bool


class ThanksOfUser(BaseModel):
    """`count` is `null` when the person does not show it."""

    user_id: uuid.UUID
    count: int | None
