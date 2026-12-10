"""Request and response models of the gear module."""

import uuid
from datetime import date
from typing import Annotated, Any, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Category = Literal["essential", "recommended", "optional"]
InventoryCategory = Literal["clothing", "shelter", "navigation", "safety", "food_water", "other"]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Weight = Annotated[int, Field(ge=0, le=50_000)]
Pace = Literal["slow", "normal", "fast", "personal"]
Group = Literal["solo", "group"]
KidsAge = Literal["under_6", "6_12", "over_12"]
Departure = Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]


class ReasonRef(BaseModel):
    """The report or hazard a reason comes from."""

    kind: Literal["hazard", "report"]
    id: str


class Reason(BaseModel):
    code: str
    params: dict[str, Any]
    refs: list[ReasonRef] = []


class RecommendedItem(BaseModel):
    item_key: str
    category: Category
    reasons: list[Reason]


class SourceStatus(BaseModel):
    available: bool
    # How many hazards, reports, warnings, water points, open huts or areas with rules the source
    # gave; `null` when the source is unavailable or has no meaningful count.
    count: int | None = None


class RecommendationSources(BaseModel):
    hazards: SourceStatus
    reports: SourceStatus
    warnings: SourceStatus
    signal: SourceStatus
    water: SourceStatus
    huts: SourceStatus
    area_rules: SourceStatus


class RecommendationInputs(BaseModel):
    # Every value is `null` when it is unknown: never 0.
    duration_s: int | None
    max_ele_m: int | None
    descent_m: int | None
    activity: str | None
    season: Literal["winter", "spring", "summer", "autumn"]
    forecast_available: bool
    # Departure time used (Romania time, `HH:MM`).
    departure: str
    # Estimated arrival (departure + duration x pace x 1.2) and sunset, Romania time; `null` when
    # the duration or the start of the route is unknown.
    estimated_arrival: str | None
    sunset: str | None
    # The pace that was used. A requested `personal` pace falls back to `normal` when the user is
    # not logged in or has too few activities.
    pace: Literal["slow", "normal", "fast", "personal"]
    pace_factor: float
    group: Group | None
    kids_age: KidsAge | None
    sources: "RecommendationSources"


class Recommendations(BaseModel):
    items: list[RecommendedItem]
    inputs: RecommendationInputs
    rules_version: str


class InventoryItem(BaseModel):
    id: uuid.UUID
    name: str
    category: InventoryCategory
    weight_g: int | None
    notes: str
    expires_on: date | None


class InventoryCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Name
    category: InventoryCategory = "other"
    weight_g: Weight | None = None
    notes: Annotated[str, StringConstraints(max_length=500)] = ""
    expires_on: date | None = None


class InventoryPatch(BaseModel):
    """Partial update: only the fields that are sent change."""

    model_config = ConfigDict(extra="forbid")

    name: Name | None = None
    category: InventoryCategory | None = None
    weight_g: Weight | None = None
    notes: Annotated[str, StringConstraints(max_length=500)] | None = None
    expires_on: date | None = None

    @model_validator(mode="after")
    def _no_null_for_required(self) -> Self:
        for field in ("name", "category", "notes"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class InventoryPage(BaseModel):
    items: list[InventoryItem]
    next_cursor: str | None = None


class GearListItem(BaseModel):
    id: uuid.UUID
    name: str
    checked: bool
    inventory_item_id: uuid.UUID | None
    weight_g: int | None


class GearListItemIn(BaseModel):
    """An item of a list. `id` keeps the identity of an item that already exists. With an
    `inventory_item_id` the name and weight default to those of the inventory item."""

    model_config = ConfigDict(extra="forbid")

    id: uuid.UUID | None = None
    name: Name | None = None
    checked: bool = False
    inventory_item_id: uuid.UUID | None = None
    weight_g: Weight | None = None

    @model_validator(mode="after")
    def _needs_a_name(self) -> Self:
        if self.name is None and self.inventory_item_id is None:
            raise ValueError("name is required without inventory_item_id")
        return self


class GearList(BaseModel):
    id: uuid.UUID
    name: str
    trail_id: uuid.UUID | None
    plan_id: uuid.UUID | None
    items: list[GearListItem]
    # Sum of the known weights; `null` when no item has a known weight. Items without a weight
    # are not counted: `unknown_weight_count` says how many there are.
    total_weight_g: int | None
    unknown_weight_count: int


class GearListPage(BaseModel):
    items: list[GearList]
    next_cursor: str | None = None


class GearListCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Name
    trail_id: uuid.UUID | None = None
    plan_id: uuid.UUID | None = None
    items: list[GearListItemIn] = []


class GearListPatch(BaseModel):
    """Partial update; `items` replaces the whole list."""

    model_config = ConfigDict(extra="forbid")

    name: Name | None = None
    items: list[GearListItemIn] | None = None

    @model_validator(mode="after")
    def _no_null(self) -> Self:
        for field in ("name", "items"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class FromRecommendations(BaseModel):
    model_config = ConfigDict(extra="forbid")

    trail_slug: str | None = None
    plan_id: uuid.UUID | None = None
    date: date
    name: Name
    with_kids: bool = False
    with_dog: bool = False
    departure: Departure | None = None
    pace: Pace = "normal"
    group: Group | None = None
    kids_age: KidsAge | None = None

    @model_validator(mode="after")
    def _one_source(self) -> Self:
        if (self.trail_slug is None) == (self.plan_id is None):
            raise ValueError("send exactly one of trail_slug and plan_id")
        return self
