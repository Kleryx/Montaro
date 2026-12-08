"""Request and response models of the collections module."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from montaro_api.modules.plans.schemas import PlanSummary
from montaro_api.modules.trails.schemas import TrailSummary

Visibility = Literal["private", "link", "public"]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Description = Annotated[str, StringConstraints(max_length=1000)]

MAX_ITEMS = 200


class CollectionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Name
    description: Description | None = None
    visibility: Visibility = "private"


class CollectionPatch(BaseModel):
    """Partial update; `description: null` clears the description."""

    model_config = ConfigDict(extra="forbid")

    name: Name | None = None
    description: Description | None = None
    visibility: Visibility | None = None

    @model_validator(mode="after")
    def _no_null_for_required(self) -> "CollectionPatch":
        for field in ("name", "visibility"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class ItemRef(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["trail", "plan"]
    id: uuid.UUID


class ItemsReplace(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[ItemRef] = Field(max_length=MAX_ITEMS)


class CollectionSummary(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    visibility: Visibility
    item_count: int
    # Only when the list is asked with `contains_type` and `contains_id`: is that item in it?
    contains: bool | None = None
    created_at: datetime
    updated_at: datetime


class CollectionPage(BaseModel):
    items: list[CollectionSummary]
    next_cursor: str | None


class Owner(BaseModel):
    """Only the id and the display name: never the e-mail."""

    id: uuid.UUID
    display_name: str


class CollectionItem(BaseModel):
    type: Literal["trail", "plan"]
    id: uuid.UUID
    position: int
    trail: TrailSummary | None
    plan: PlanSummary | None


class Collection(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    visibility: Visibility
    owner: Owner
    items: list[CollectionItem]
    created_at: datetime
    updated_at: datetime
