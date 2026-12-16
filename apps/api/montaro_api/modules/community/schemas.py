"""Request and response models of the community module."""

import uuid
from datetime import datetime
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from montaro_api.core.pagination import Page
from montaro_api.modules.community.schema import (
    MAX_COMMENT_TEXT,
    MAX_POST_PHOTOS,
    MAX_POST_TEXT,
)
from montaro_api.modules.photos.schemas import Urls

PostType = Literal["activity", "trail", "photo", "question", "conditions"]
PostVisibility = Literal["public", "followers", "group"]
RefKind = Literal["trail", "activity", "peak", "hut", "photo"]
ReactionKind = Literal["walk", "peak", "forest", "heart"]
FeedScope = Literal["following", "for_you", "nearby"]

PostText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_POST_TEXT)]
CommentText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_COMMENT_TEXT)
]


class Ref(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: RefKind
    id: uuid.UUID


class ActivityShare(BaseModel):
    """What the author chooses to show of an activity. Everything is off by default."""

    model_config = ConfigDict(extra="forbid")

    show_map: bool = False
    show_stats: bool = False
    show_photos: bool = False
    photo_ids: list[uuid.UUID] = Field(default_factory=list, max_length=6)


PlaceKind = Literal["trail", "peak", "hut"]


class PlaceRef(BaseModel):
    """The place a photo is about, chosen by the author (never read from the file)."""

    model_config = ConfigDict(extra="forbid")

    kind: PlaceKind
    id: uuid.UUID


class PostPhotoIn(BaseModel):
    """A photo already uploaded (`POST /community/photo-uploads`) to put in a post."""

    model_config = ConfigDict(extra="forbid")

    upload_id: uuid.UUID
    caption: str | None = Field(default=None, max_length=300)
    alt_text: str | None = Field(default=None, max_length=300)
    place: PlaceRef | None = None
    # The author declares the photo is theirs; `false` is refused.
    own_content: Literal[True]


class PhotoUploadIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content_type: str
    size_bytes: int = Field(gt=0)


class PhotoUploadOut(BaseModel):
    upload_id: uuid.UUID
    upload_url: str
    expires_at: datetime


class PhotoOrderIn(BaseModel):
    """All the photo ids of the post, in the new order."""

    model_config = ConfigDict(extra="forbid")

    photo_ids: list[uuid.UUID] = Field(max_length=MAX_POST_PHOTOS)


class PostCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: PostType
    text: PostText = ""
    ref: Ref | None = None
    visibility: PostVisibility = "followers"
    group_id: uuid.UUID | None = None
    share: ActivityShare | None = None
    photos: list[PostPhotoIn] = Field(default_factory=list, max_length=MAX_POST_PHOTOS)

    @model_validator(mode="after")
    def _consistent(self) -> Self:
        if self.type == "activity":
            if self.ref is None or self.ref.kind != "activity":
                raise ValueError("an activity post needs an activity reference")
        elif self.share is not None:
            raise ValueError("share is only for activity posts")
        if self.type == "trail" and (self.ref is None or self.ref.kind != "trail"):
            raise ValueError("a trail post needs a trail reference")
        if self.type == "photo" and (self.ref is None or self.ref.kind != "photo"):
            raise ValueError("a photo post needs a photo reference")
        if self.type in ("question", "conditions") and not self.text:
            raise ValueError("text is required")
        if self.type != "activity" and self.ref is not None and self.ref.kind == "activity":
            raise ValueError("only activity posts reference an activity")
        if self.visibility == "group" and self.group_id is None:
            raise ValueError("group_id is required for group visibility")
        if self.visibility != "group" and self.group_id is not None:
            raise ValueError("group_id is only for group visibility")
        return self


class PostPatch(BaseModel):
    """Only the text and the audience can change; what a post refers to cannot."""

    model_config = ConfigDict(extra="forbid")

    text: PostText | None = None
    visibility: PostVisibility | None = None
    group_id: uuid.UUID | None = None


class Author(BaseModel):
    id: uuid.UUID
    display_name: str
    avatar: str | None = None


class RefOut(BaseModel):
    kind: RefKind
    id: uuid.UUID
    name: str | None
    slug: str | None = None
    thumb_url: str | None = None


class ActivityStats(BaseModel):
    distance_m: float | None
    ascent_m: float | None
    moving_time_s: float | None


class ShareOut(BaseModel):
    """`day` is the date only. `route` is generalized (about 1 km) and `null` until
    `route_visible_at`; the exact track and start point are never part of a post."""

    show_map: bool
    show_stats: bool
    show_photos: bool
    day: str | None
    stats: ActivityStats | None
    route: list[list[float]] | None
    route_visible_at: datetime | None
    photo_urls: list[str]


class PlaceOut(BaseModel):
    kind: PlaceKind
    id: uuid.UUID
    name: str | None


class PostPhoto(BaseModel):
    """`urls` is `null` while the photo is not shown (rejected or hidden); only the author sees
    a photo that waits for review."""

    id: uuid.UUID
    status: Literal["processing", "visible", "pending_review", "rejected"]
    urls: Urls | None
    caption: str | None
    alt_text: str | None
    place: PlaceOut | None
    created_at: datetime


class GridPhoto(BaseModel):
    """A photo of the community grid: always public, with the post it belongs to."""

    id: uuid.UUID
    post_id: uuid.UUID
    urls: Urls
    caption: str | None
    alt_text: str | None
    place: PlaceOut | None
    author: Author
    created_at: datetime


class GridPage(Page[GridPhoto]):
    pass


class Post(BaseModel):
    id: uuid.UUID
    type: PostType
    author: Author
    text: str
    ref: RefOut | None
    visibility: PostVisibility
    group_id: uuid.UUID | None
    county_id: uuid.UUID | None
    activity_type: str | None
    share: ShareOut | None
    photos: list[PostPhoto] = Field(default_factory=list)
    status: Literal["visible", "hidden"]
    reaction_counts: dict[str, int]
    my_reaction: ReactionKind | None
    comment_count: int
    saved: bool
    created_at: datetime
    updated_at: datetime


class PostPage(Page[Post]):
    # `false` when `for_you` had nothing about the person to match on: the feed is then the
    # newest public posts, not a guess.
    personalized: bool | None = None


class CommentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: CommentText
    parent_id: uuid.UUID | None = None


class Comment(BaseModel):
    id: uuid.UUID
    post_id: uuid.UUID
    parent_id: uuid.UUID | None
    author: Author
    text: str
    status: Literal["visible", "hidden"]
    reaction_counts: dict[str, int]
    my_reaction: ReactionKind | None
    created_at: datetime


class CommentPage(Page[Comment]):
    pass


class ReactionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: ReactionKind


class ReactionOut(BaseModel):
    kind: ReactionKind | None
    reaction_counts: dict[str, int]


class FollowOut(BaseModel):
    user_id: uuid.UUID
    following: bool


class FollowedUser(BaseModel):
    user: Author
    since: datetime


class FollowedPage(Page[FollowedUser]):
    pass


class SaveOut(BaseModel):
    post_id: uuid.UUID
    saved: bool
