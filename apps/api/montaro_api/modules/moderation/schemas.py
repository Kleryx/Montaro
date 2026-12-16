import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from montaro_api.core.pagination import Page

TargetType = Literal["review", "photo", "report", "hazard", "question", "answer", "marking_report", "post", "comment"]
# Photos are checked before they are shown and are not flagged any more (#1025); they stay a queue
# type for the photos that wait for pre-moderation.
NOT_FLAGGABLE: frozenset[str] = frozenset({"photo"})
Reason = Literal[
    "spam", "offensive", "wrong_location", "personal_data", "dangerous_advice", "other"
]


class Target(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: TargetType
    id: uuid.UUID


class FlagIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target: Target
    reason: Reason
    text: str | None = Field(default=None, max_length=500)


class FlagOut(BaseModel):
    id: uuid.UUID
    target: Target
    reason: Reason
    created_at: datetime


class PreviewAuthor(BaseModel):
    id: uuid.UUID | None
    display_name: str


class Preview(BaseModel):
    text: str | None
    image_url: str | None
    author: PreviewAuthor


class Item(BaseModel):
    id: uuid.UUID
    target: Target
    flags_count: int
    reasons: list[Reason]
    preview: Preview
    auto_hidden: bool
    created_at: datetime
    status: Literal["open", "resolved"]


ItemPage = Page[Item]


class Warning_(BaseModel):
    """A warning a moderator gave the caller. The text of the note is the moderator's."""

    id: uuid.UUID
    target: Target
    note: str | None
    created_at: datetime


WarningPage = Page[Warning_]


class DecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal["approve", "hide", "delete", "warn"]
    note: str | None = Field(default=None, max_length=500)
    ban_user_days: Literal[0, 7, 30] | None = None
