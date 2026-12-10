"""Request and response models of the avalanche module."""

import uuid
from datetime import datetime
from typing import Annotated, Any

from pydantic import BaseModel, Field

Level = Annotated[int, Field(ge=1, le=5)]
Threshold = Annotated[int, Field(ge=1, le=3000)]
Note = Annotated[str, Field(max_length=2000)]


class BulletinIn(BaseModel):
    # Source and period are checked by the service so that they give `source_required` and
    # `invalid_validity` rather than a generic validation error.
    valid_from: datetime | None = None
    valid_until: datetime | None = None
    level_below: Level
    level_above: Level
    elevation_threshold_m: Threshold
    source_name: str | None = None
    source_url: str | None = None
    published_at: datetime
    note_ro: Note | None = None
    note_en: Note | None = None
    area_ids: list[uuid.UUID] = Field(min_length=1, max_length=100)


class BulletinPatch(BaseModel):
    valid_from: datetime | None = None
    valid_until: datetime | None = None
    level_below: Level | None = None
    level_above: Level | None = None
    elevation_threshold_m: Threshold | None = None
    source_name: str | None = None
    source_url: str | None = None
    published_at: datetime | None = None
    note_ro: Note | None = None
    note_en: Note | None = None
    area_ids: list[uuid.UUID] | None = Field(default=None, min_length=1, max_length=100)


class AreaRef(BaseModel):
    id: uuid.UUID
    name: str | None
    kind: str


class BulletinOut(BaseModel):
    id: uuid.UUID
    valid_from: datetime
    valid_until: datetime
    level_below: int
    level_above: int
    elevation_threshold_m: int
    source_name: str
    source_url: str
    published_at: datetime
    note_ro: str | None
    note_en: str | None
    area_ids: list[uuid.UUID]
    areas: list[AreaRef]
    active: bool
    created_by: uuid.UUID | None
    updated_at: datetime


class BulletinList(BaseModel):
    items: list[BulletinOut]
    next_cursor: str | None = None


class PublicBulletin(BaseModel):
    """What the trail page shows: no editor data, the note already in the requested language."""

    level_below: int
    level_above: int
    elevation_threshold_m: int
    valid_from: datetime
    valid_until: datetime
    source_name: str
    source_url: str
    published_at: datetime
    note: str | None


class TrailAvalanche(BaseModel):
    items: list[PublicBulletin]


class MapArea(BaseModel):
    """One area with an active bulletin, for the winter map (#712); `geometry` is GeoJSON."""

    area_name: str | None
    geometry: dict[str, Any]
    bulletin: PublicBulletin


class AvalancheMap(BaseModel):
    items: list[MapArea]
