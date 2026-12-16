"""Request and response models of the clubs (issue #1338)."""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, StringConstraints, field_validator, model_validator

from montaro_api.core.pagination import Page
from montaro_api.modules.community.clubs_schema import (
    MAX_CLUB_NAME,
    MAX_DESCRIPTION,
    MAX_EVENT_DESCRIPTION,
    MAX_EVENT_PLACE,
    MAX_EVENT_TITLE,
    MAX_RULES,
    MAX_TOPIC_COMMENT,
    MAX_TOPIC_TEXT,
    MAX_TOPIC_TITLE,
)
from montaro_api.modules.community.schemas import Author

ClubType = Literal["region", "activity", "private"]
Interest = Literal[
    "hiking", "trail_running", "families", "beginners", "photography", "mtb", "ski_touring", "other"
]
ClubRole = Literal["admin", "moderator", "member"]
EventRsvp = Literal["going", "maybe", "not_going"]

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=MAX_CLUB_NAME)]
Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_DESCRIPTION)]
Rules = Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_RULES)]
TopicTitle = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_TOPIC_TITLE)
]
TopicText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_TOPIC_TEXT)]
CommentText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_TOPIC_COMMENT)
]
EventTitle = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_EVENT_TITLE)
]
EventPlace = Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_EVENT_PLACE)]
EventText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_EVENT_DESCRIPTION)]


class ClubCreate(BaseModel):
    """`region` needs a `county_id`, `activity` an `interest`; `private` clubs are joined only
    with an invitation and are invisible to everyone else."""

    model_config = ConfigDict(extra="forbid")

    name: Name
    description: Description = ""
    club_type: ClubType
    interest: Interest | None = None
    county_id: uuid.UUID | None = None
    rules: Rules = ""

    @model_validator(mode="after")
    def _by_type(self) -> Self:
        if self.club_type == "region" and self.county_id is None:
            raise ValueError("county_id is required for a region club")
        if self.club_type == "activity" and self.interest is None:
            raise ValueError("interest is required for an activity club")
        return self


class ClubPatch(BaseModel):
    """The type of a club does not change; `interest` and `county_id` follow it."""

    model_config = ConfigDict(extra="forbid")

    name: Name | None = None
    description: Description | None = None
    interest: Interest | None = None
    county_id: uuid.UUID | None = None
    rules: Rules | None = None


class CountyRef(BaseModel):
    id: uuid.UUID
    name: str | None


class Club(BaseModel):
    id: uuid.UUID
    name: str
    description: str
    club_type: ClubType
    interest: Interest | None
    county: CountyRef | None
    rules: str
    member_count: int
    my_role: ClubRole | None  # null: not a member
    created_at: datetime


ClubPage = Page[Club]


class JoinIn(BaseModel):
    """`accept_rules` is required when the club has rules; `token` is the invitation of a
    private club."""

    model_config = ConfigDict(extra="forbid")

    accept_rules: bool = False
    token: str | None = None


class InviteOut(BaseModel):
    invite_url: str
    expires_at: datetime


class Member(BaseModel):
    user: Author
    role: ClubRole
    joined_at: datetime


MemberPage = Page[Member]


class RoleIn(BaseModel):
    """`admin` hands the club over: the target becomes the admin and the caller a moderator."""

    model_config = ConfigDict(extra="forbid")

    role: Literal["admin", "moderator", "member"]


class TopicCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: TopicTitle
    text: TopicText = ""


class TopicPatch(BaseModel):
    """The author edits `title` and `text`; moderators and admins also pin and lock."""

    model_config = ConfigDict(extra="forbid")

    title: TopicTitle | None = None
    text: TopicText | None = None
    pinned: bool | None = None
    locked: bool | None = None


class Topic(BaseModel):
    id: uuid.UUID
    club_id: uuid.UUID
    author: Author
    title: str
    text: str
    pinned: bool
    locked: bool
    comment_count: int
    last_activity_at: datetime
    created_at: datetime


TopicPage = Page[Topic]


class CommentIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: CommentText


class TopicComment(BaseModel):
    id: uuid.UUID
    topic_id: uuid.UUID
    author: Author
    text: str
    created_at: datetime


TopicCommentPage = Page[TopicComment]


class EventCreate(BaseModel):
    """A club event. `trail_id` links a trail (the planner opens from it), `event_id` an
    approved event of `/events`, `plan_id` a plan of the creator."""

    model_config = ConfigDict(extra="forbid")

    title: EventTitle
    starts_at: datetime
    place_name: EventPlace | None = None
    description: EventText | None = None
    trail_id: uuid.UUID | None = None
    event_id: uuid.UUID | None = None
    plan_id: uuid.UUID | None = None

    @field_validator("starts_at")
    @classmethod
    def _utc(cls, value: datetime) -> datetime:
        return (value if value.tzinfo else value.replace(tzinfo=UTC)).astimezone(UTC)


class LinkRef(BaseModel):
    id: uuid.UUID
    name: str | None
    slug: str | None = None


class ClubEvent(BaseModel):
    id: uuid.UUID
    club_id: uuid.UUID
    title: str
    starts_at: datetime
    place_name: str | None
    description: str | None
    trail: LinkRef | None
    event: LinkRef | None
    plan_id: uuid.UUID | None
    created_by: Author
    going_count: int
    maybe_count: int
    my_rsvp: EventRsvp | None


ClubEventPage = Page[ClubEvent]


class RsvpIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: EventRsvp
