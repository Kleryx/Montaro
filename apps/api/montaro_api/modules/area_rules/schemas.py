"""Request and response models of the area rules."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

Dogs = Literal["allowed", "leashed", "forbidden", "unknown"]
Camping = Literal["designated_only", "forbidden", "allowed", "unknown"]
Fires = Literal["forbidden", "designated_only", "allowed", "unknown"]
Drones = Literal["forbidden", "permit_required", "allowed", "unknown"]
Fee = Literal["none", "required", "unknown"]
Note = Annotated[str, Field(max_length=1000)]


class RulesIn(BaseModel):
    dogs: Dogs = "unknown"
    camping: Camping = "unknown"
    fires: Fires = "unknown"
    drones: Drones = "unknown"
    fee: Fee = "unknown"
    fee_note: Note | None = None
    other_ro: Note | None = None
    other_en: Note | None = None
    # Required, but checked by the service so that a missing source gives `source_required`.
    source_url: str | None = None
    verified_at: datetime | None = None


class Rules(BaseModel):
    dogs: Dogs
    camping: Camping
    fires: Fires
    drones: Drones
    fee: Fee
    fee_note: str | None
    other_ro: str | None
    other_en: str | None
    source_url: str | None  # null = no rules filled in yet
    verified_at: datetime | None


class AreaRulesOut(BaseModel):
    area_id: uuid.UUID
    name: str
    rules: Rules


class TrailAreaRules(BaseModel):
    items: list[AreaRulesOut]


class EditableArea(BaseModel):
    id: uuid.UUID
    name: str
    has_rules: bool


class EditableAreas(BaseModel):
    items: list[EditableArea]
