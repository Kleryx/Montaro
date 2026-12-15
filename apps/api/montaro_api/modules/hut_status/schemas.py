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


ProgramState = Literal["all_year", "seasonal", "closed", "unknown"]
Month = Annotated[int, Field(ge=1, le=12)]


class HutProgramIn(BaseModel):
    """The schedule a keeper sets for their hut (#793)."""

    state: ProgramState
    months: Annotated[list[Month], Field(max_length=12)] | None = None
    phones: Annotated[list[Annotated[str, Field(max_length=40)]], Field(max_length=5)] = []
    website: Annotated[str | None, Field(max_length=300)] = None
    note_ro: Annotated[str | None, Field(max_length=500)] = None
    note_en: Annotated[str | None, Field(max_length=500)] = None
    # Indicative prices, free text written by the keeper (#1042).
    prices_ro: Annotated[str | None, Field(max_length=500)] = None
    prices_en: Annotated[str | None, Field(max_length=500)] = None


class HutProgramOut(BaseModel):
    state: ProgramState
    months: list[int] | None
    phones: list[str]
    website: str | None
    note_ro: str | None
    note_en: str | None
    prices_ro: str | None = None
    prices_en: str | None = None
    sources: list[str]
    source_date: str | None
    # `public_source`: gathered from public pages, not guaranteed; `keeper`: set by the keeper.
    origin: Literal["public_source", "keeper"]
    checked_at: datetime
    # Whether the schedule says the hut is open this month (Romanian time).
    open_now: bool | None


class HutOnMap(BaseModel):
    """A hut or refuge and its current status, for the map (#715)."""

    poi_id: str
    category: str
    name: str | None
    lon: float
    lat: float
    # The keeper's recent status first; otherwise what the schedule says for this month.
    status: Status
    status_from: Literal["keeper", "program"] | None
    updated_at: datetime | None
    stale: bool
    program: HutProgramOut | None = None


class HutsOnMap(BaseModel):
    items: list[HutOnMap]
