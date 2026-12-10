"""Request and response models of the hut status module."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

Status = Literal["open", "closed", "unknown"]
Water = Literal["available", "unavailable", "unknown"]


class HutStatusIn(BaseModel):
    status: Status
    water: Water = "unknown"
    note_ro: Annotated[str | None, Field(max_length=500)] = None
    note_en: Annotated[str | None, Field(max_length=500)] = None


class HutStatusOut(BaseModel):
    status: Status
    water: Water
    note: str | None
    # Both languages too, so the web app shows the note in the page language.
    note_ro: str | None = None
    note_en: str | None = None
    updated_at: datetime | None
    stale: bool


class HutOnMap(BaseModel):
    """A hut or refuge and its current status, for the map (#715)."""

    poi_id: str
    category: str
    name: str | None
    lon: float
    lat: float
    status: Status
    updated_at: datetime | None
    stale: bool


class HutsOnMap(BaseModel):
    items: list[HutOnMap]
