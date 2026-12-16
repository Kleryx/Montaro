import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool


class DeviceIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expo_push_token: str = Field(min_length=1, max_length=200)
    platform: Literal["ios", "android"]
    locale: Literal["ro", "en"]


class Channels(BaseModel):
    model_config = ConfigDict(extra="forbid")

    push: bool = True
    email: bool = True
    in_app: bool = True


class Preferences(BaseModel):
    alerts_saved_trails: bool = True
    trip_plan: bool = True
    community_replies: bool = True
    achievements: bool = True
    product_news: bool = False
    channels: Channels = Channels()


class ChannelsPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    push: StrictBool | None = None
    email: StrictBool | None = None
    in_app: StrictBool | None = None


class PreferencesPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    alerts_saved_trails: StrictBool | None = None
    trip_plan: StrictBool | None = None
    community_replies: StrictBool | None = None
    achievements: StrictBool | None = None
    product_news: StrictBool | None = None
    channels: ChannelsPatch | None = None


class InboxItem(BaseModel):
    id: uuid.UUID
    kind: str
    category: Literal["achievements", "messages", "community", "alerts", "plans", "system"]
    title: dict[str, str]
    body: dict[str, str]
    url: str
    count: int = 1
    created_at: datetime
    read_at: datetime | None = None


class InboxPage(BaseModel):
    items: list[InboxItem]
    next_cursor: str | None = None


class UnreadCount(BaseModel):
    unread: int
