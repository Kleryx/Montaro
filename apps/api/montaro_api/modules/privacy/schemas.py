"""Request and response models of privacy zones."""

import uuid
from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator


class ZoneCreate(BaseModel):
    label: Annotated[str, Field(min_length=1, max_length=40)]
    center: Annotated[list[float], Field(min_length=2, max_length=2)]
    radius_m: Literal[200, 500, 1000]

    @field_validator("label")
    @classmethod
    def _label(cls, value: str) -> str:
        value = value.strip()
        if not 1 <= len(value) <= 40:
            raise ValueError("label must have 1 to 40 characters")
        return value

    @field_validator("center")
    @classmethod
    def _center(cls, value: list[float]) -> list[float]:
        lon, lat = value
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            raise ValueError("center must be [lon, lat] in WGS 84")
        return [lon, lat]


class ZoneOut(BaseModel):
    id: uuid.UUID
    label: str
    center: list[float]
    radius_m: int


class ZoneList(BaseModel):
    items: list[ZoneOut]


class TrailHeatOptInIn(BaseModel):
    enabled: bool


class TrailHeatOptInOut(BaseModel):
    enabled: bool


class PlanBadgeOptInIn(BaseModel):
    enabled: bool


class PlanBadgeOptInOut(BaseModel):
    enabled: bool


class MemberOptInIn(BaseModel):
    enabled: bool


class MemberOptInOut(BaseModel):
    enabled: bool


class NewMemberOut(BaseModel):
    """Only a first name or nickname and the month of joining: nothing else about the person."""

    name: str
    joined_at: str


class NewMemberList(BaseModel):
    items: list[NewMemberOut]
