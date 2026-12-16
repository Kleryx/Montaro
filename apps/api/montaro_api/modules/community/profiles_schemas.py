"""Request and response models of the public profile (#1337)."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from montaro_api.modules.community.profiles_schema import MAX_BIO, MAX_REGIONS, MAX_SHOWCASE
from montaro_api.modules.community.schemas import Author, Post

FollowPolicy = Literal["everyone", "nobody"]
Bio = Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_BIO)]


class RegionOut(BaseModel):
    id: uuid.UUID
    name: str


class ShowcaseBadge(BaseModel):
    """An unlocked achievement chosen for the showcase. No progress, no comparison."""

    id: str
    group: str
    tier: str
    unlocked_at: datetime


class ProfileSettings(BaseModel):
    """What the person shares. Everything is off by default."""

    show_bio: bool
    show_regions: bool
    show_showcase: bool
    show_recent_trips: bool
    show_followers: bool
    who_can_follow: FollowPolicy
    who_can_friend: FollowPolicy = "everyone"


class MyProfile(BaseModel):
    handle: str
    # `true` only while the person agreed to be listed (`/me/member-opt-in`): without it the
    # public page does not exist.
    listed: bool
    bio: str
    regions: list[RegionOut]
    showcase: list[str]
    settings: ProfileSettings


class MyProfilePatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    bio: Bio | None = None
    region_ids: list[uuid.UUID] | None = Field(default=None, max_length=MAX_REGIONS)
    showcase: list[Annotated[str, StringConstraints(min_length=1, max_length=80)]] | None = Field(
        default=None, max_length=MAX_SHOWCASE
    )
    show_bio: bool | None = None
    show_regions: bool | None = None
    show_showcase: bool | None = None
    show_recent_trips: bool | None = None
    show_followers: bool | None = None
    who_can_follow: FollowPolicy | None = None
    who_can_friend: FollowPolicy | None = None


class PublicProfile(BaseModel):
    """A field the person did not make public is `null`; a public one that is empty is `""` or
    `[]`. Nothing here is a position, a ranking or a count of peaks."""

    user: Author
    handle: str
    is_self: bool
    bio: str | None
    regions: list[RegionOut] | None
    showcase: list[ShowcaseBadge] | None
    recent_trips: list[Post] | None
    follower_count: int | None
    following: bool
    can_follow: bool
    blocked: bool
