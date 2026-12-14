"""Request and response models of the hazards module."""

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field

HazardType = Literal[
    "bear", "sheepdog", "infrastructure", "rockfall", "fallen_tree", "flooding", "other"
]


class HazardIn(BaseModel):
    type: HazardType
    geometry: dict[str, Any]
    observed_at: datetime
    text: Annotated[str, Field(max_length=500)]
    photo_ids: Annotated[list[uuid.UUID], Field(max_length=5)] = Field(default_factory=list)


class AuthorOut(BaseModel):
    id: uuid.UUID
    display_name: str


class HazardOut(BaseModel):
    id: uuid.UUID
    type: HazardType
    geometry: dict[str, Any]
    observed_at: datetime
    expires_at: datetime
    text: str
    author: AuthorOut
    confirmations: int
    status: Literal["visible", "hidden"]


class HazardList(BaseModel):
    items: list[HazardOut]
