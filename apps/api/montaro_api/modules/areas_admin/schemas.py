"""Request and response models of the areas_admin module."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel


class AreaIn(BaseModel):
    # Length and uniqueness are checked by the service, to give specific error codes.
    name: str
    geometry: dict[str, Any]


class AreaPatch(BaseModel):
    name: str | None = None
    geometry: dict[str, Any] | None = None


class AreaOut(BaseModel):
    id: uuid.UUID
    kind: Literal["massif"]
    name: str
    geometry: dict[str, Any]
    source: Literal["osm", "editor"]
    # Only massifs drawn by editors can be changed here; imported ones are read-only.
    editable: bool
    area_km2: float
    # Number of trails linked to the massif; `None` when unknown.
    trail_count: int | None
    updated_at: datetime | None


class AreaList(BaseModel):
    items: list[AreaOut]
