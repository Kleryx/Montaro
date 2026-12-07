"""Request and response models of the trail reports module."""

import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

Condition = Literal[
    "good",
    "snow",
    "ice",
    "mud",
    "fallen_trees",
    "damaged_marking",
    "water_source_dry",
    "water_source_ok",
    "high_water",
    "rockfall",
    "closed",
]
Freshness = Literal["recent", "older", "old"]


class TrailReportIn(BaseModel):
    hiked_on: date
    conditions: Annotated[list[Condition], Field(min_length=1, max_length=6)]
    text: Annotated[str | None, Field(max_length=1000)] = None


class AuthorOut(BaseModel):
    id: uuid.UUID
    display_name: str


class TrailReport(BaseModel):
    id: uuid.UUID
    author: AuthorOut
    hiked_on: date
    conditions: list[Condition]
    text: str | None
    photos_count: int
    freshness: Freshness
    created_at: datetime


class TrailReportPage(BaseModel):
    items: list[TrailReport]
    next_cursor: str | None
