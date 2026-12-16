"""Request and response bodies of the community chats (issue #1339)."""

import uuid
from datetime import datetime
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from montaro_api.core.pagination import Page
from montaro_api.modules.community.messages_schema import (
    MAX_GROUP_MEMBERS,
    MAX_MESSAGE_TEXT,
    MAX_TITLE,
)
from montaro_api.modules.community.schemas import Author

AttachmentKind = Literal["trail", "plan", "photo"]
ConversationKind = Literal["direct", "group", "club"]
Answer = Literal["yes", "maybe", "no"]
ReportReason = Literal["spam", "offensive", "personal_data", "dangerous_advice", "other"]


class AttachmentIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: AttachmentKind
    id: uuid.UUID


class ConversationCreate(BaseModel):
    """`direct`: `user_id`. `group` (friends): `member_ids` and a `title`. `club`: `club_id`."""

    model_config = ConfigDict(extra="forbid")

    kind: ConversationKind
    user_id: uuid.UUID | None = None
    member_ids: list[uuid.UUID] = Field(default_factory=list, max_length=MAX_GROUP_MEMBERS)
    title: str | None = Field(default=None, max_length=MAX_TITLE)
    club_id: uuid.UUID | None = None

    @field_validator("title")
    @classmethod
    def _title(cls, value: str | None) -> str | None:
        value = value.strip() if value else None
        return value or None

    @model_validator(mode="after")
    def _consistent(self) -> Self:
        if self.kind == "direct" and self.user_id is None:
            raise ValueError("user_id is required for a direct chat")
        if self.kind == "group" and (not self.member_ids or not self.title):
            raise ValueError("member_ids and title are required for a group")
        if self.kind == "club" and self.club_id is None:
            raise ValueError("club_id is required for a club chat")
        return self


class MessageCreate(BaseModel):
    """A message needs text or an attachment. `join: true` asks "vin cu mine?" and needs a plan
    as attachment."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(default="", max_length=MAX_MESSAGE_TEXT)
    attachment: AttachmentIn | None = None
    join: bool = False

    @field_validator("text")
    @classmethod
    def _text(cls, value: str) -> str:
        return value.strip()

    @model_validator(mode="after")
    def _consistent(self) -> Self:
        if not self.text and self.attachment is None:
            raise ValueError("text or attachment is required")
        if self.join and (self.attachment is None or self.attachment.kind != "plan"):
            raise ValueError("a join question needs a plan as attachment")
        return self


class ResponseIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answer: Answer


class ReportIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: ReportReason
    text: str | None = Field(default=None, max_length=500)


class AttachmentOut(BaseModel):
    kind: AttachmentKind
    id: uuid.UUID
    name: str | None = None  # null: unknown, or no longer available
    slug: str | None = None
    thumb_url: str | None = None
    available: bool = True


class ResponseOut(BaseModel):
    user: Author
    answer: Answer
    at: datetime


class MessageOut(BaseModel):
    id: uuid.UUID
    conversation_id: uuid.UUID
    author: Author
    kind: Literal["text", "join"]
    text: str
    attachment: AttachmentOut | None = None
    responses: list[ResponseOut] = Field(default_factory=list)
    my_answer: Answer | None = None
    mine: bool
    created_at: datetime


class MessagePage(Page[MessageOut]):
    pass


class LastMessage(BaseModel):
    author_id: uuid.UUID
    text: str
    has_attachment: bool
    created_at: datetime


class ClubOut(BaseModel):
    id: uuid.UUID
    name: str


class ConversationOut(BaseModel):
    id: uuid.UUID
    kind: ConversationKind
    title: str | None = None
    club: ClubOut | None = None
    members: list[Author]  # the other people (direct) or all people (group, club), without me
    member_count: int
    last_message: LastMessage | None = None
    unread: bool
    can_write: bool
    created_at: datetime
    last_message_at: datetime


class ConversationPage(Page[ConversationOut]):
    pass


class ReportOut(BaseModel):
    message_id: uuid.UUID
    reported: bool = True


class ReadOut(BaseModel):
    conversation_id: uuid.UUID
    read_at: datetime


class UnreadConversation(BaseModel):
    conversation_id: uuid.UUID
    count: int


class UnreadOut(BaseModel):
    """`total` is the sum of the counts (each capped at 99); only conversations with unread
    messages are listed."""

    total: int
    conversations: list[UnreadConversation]
