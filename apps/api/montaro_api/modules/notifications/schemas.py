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


class Preferences(BaseModel):
    alerts_saved_trails: bool = True
    trip_plan: bool = True
    community_replies: bool = True
    product_news: bool = False
    channels: Channels = Channels()


class ChannelsPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    push: StrictBool | None = None
    email: StrictBool | None = None


class PreferencesPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    alerts_saved_trails: StrictBool | None = None
    trip_plan: StrictBool | None = None
    community_replies: StrictBool | None = None
    product_news: StrictBool | None = None
    channels: ChannelsPatch | None = None
