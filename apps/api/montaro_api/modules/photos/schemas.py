import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from montaro_api.core.pagination import Page

TargetType = Literal["trail", "poi", "report", "hazard", "marking_report"]
PhotoStatus = Literal["processing", "visible", "pending_review", "rejected"]


class Target(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: TargetType
    id: uuid.UUID


class UploadIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Checked in the service so an unsupported type answers 415 and a big file 413.
    content_type: str
    size_bytes: int = Field(gt=0)
    target: Target


class UploadOut(BaseModel):
    upload_id: uuid.UUID
    upload_url: str
    expires_at: datetime


class Location(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lon: float = Field(ge=-180, le=180)
    lat: float = Field(ge=-90, le=90)


class CompleteIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    caption: str | None = Field(default=None, max_length=300)
    alt_text: str | None = Field(default=None, max_length=300)
    # Only sent when the user ticked "Attach location"; never read from the file.
    location: Location | None = None
    taken_at: datetime | None = None


class CompleteOut(BaseModel):
    photo_id: uuid.UUID
    status: Literal["processing"] = "processing"


class Author(BaseModel):
    id: uuid.UUID
    display_name: str


class Urls(BaseModel):
    thumb_400: str
    medium_1024: str
    large_2048: str


class Photo(BaseModel):
    id: uuid.UUID
    status: PhotoStatus
    urls: Urls | None
    caption: str | None
    alt_text: str | None
    author: Author
    location: Location | None
    taken_at: datetime | None
    created_at: datetime


PhotoPage = Page[Photo]


class Cover(BaseModel):
    """The cover photo of a trail (#638): chosen by an editor, or the most recent visible one."""

    photo_id: uuid.UUID
    urls: Urls
    alt_text: str | None
    author: Author
    chosen: bool


class CoverIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    photo_id: uuid.UUID


class SourceUsage(BaseModel):
    source: Literal["user", "import"]
    photos: int
    bytes: int
    added_30d_photos: int
    added_30d_bytes: int


class DayGrowth(BaseModel):
    date: str  # YYYY-MM-DD, Romanian day
    photos: int
    bytes: int


class BucketReport(BaseModel):
    """What the last nightly cleanup counted in the bucket itself."""

    run_at: datetime
    objects: int
    bytes: int
    rejected_deleted: int
    orphan_photos_deleted: int
    orphan_uploads_deleted: int


class StorageStats(BaseModel):
    sources: list[SourceUsage]
    growth: list[DayGrowth]  # the last 30 days, oldest first, days without photos included
    photos_total: int
    bytes_total: int
    # Photos saved before sizes were recorded: their bytes are unknown, not zero.
    photos_without_size: int
    bucket: BucketReport | None  # None until the cleanup ran once
