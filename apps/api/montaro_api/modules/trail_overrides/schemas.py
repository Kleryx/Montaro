"""Request and response models of the trail_overrides module."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

OverrideStatus = Literal["active", "needs_review"]
REASON_MIN, REASON_MAX = 10, 500
URL_MAX = 2000


class OverrideIn(BaseModel):
    value: Any
    reason: str = Field(min_length=REASON_MIN, max_length=REASON_MAX)
    source_url: str | None = Field(default=None, max_length=URL_MAX)


class CreatedBy(BaseModel):
    id: uuid.UUID | None
    display_name: str | None


class Override(BaseModel):
    id: uuid.UUID
    field: str
    value: Any
    reason: str
    source_url: str | None
    status: OverrideStatus
    created_by: CreatedBy
    created_at: datetime
    geometry_hash_at_creation: str | None


class OverrideList(BaseModel):
    items: list[Override]


class ListedOverride(Override):
    trail_id: uuid.UUID
    slug: str | None
    name: str | None
