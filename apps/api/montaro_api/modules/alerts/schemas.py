"""Request and response models of the alerts module."""

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field

AlertType = Literal[
    "closure", "weather", "avalanche", "wildlife", "rockfall", "water", "infrastructure", "other"
]
Severity = Literal["info", "warning", "critical"]
Text = Annotated[str, Field(min_length=1, max_length=2000)]


class LocalizedIn(BaseModel):
    ro: Text
    en: Annotated[str, Field(min_length=1, max_length=2000)] | None = None


class LocalizedOut(BaseModel):
    ro: str
    en: str | None


class SourceIn(BaseModel):
    name: str | None = None
    url: str | None = None


class SourceOut(BaseModel):
    name: str
    url: str


class RecurrenceIn(BaseModel):
    """Yearly window; the service checks the dates (`invalid_recurrence`)."""

    model_config = ConfigDict(populate_by_name=True)

    type: str
    from_: str = Field(alias="from")
    until: str


class RecurrenceOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    type: Literal["yearly"]
    from_: str = Field(serialization_alias="from", validation_alias="from")
    until: str


class AlertIn(BaseModel):
    type: AlertType
    severity: Severity
    title: LocalizedIn
    body: LocalizedIn
    # Checked by the service so that a missing or non-https source gives `source_required`.
    source: SourceIn | None = None
    published_at: datetime
    valid_from: datetime
    valid_until: datetime | None = None
    geometry: dict[str, Any]
    trail_ids: list[uuid.UUID] = Field(default_factory=list, max_length=100)
    area_ids: list[uuid.UUID] = Field(default_factory=list, max_length=100)
    recurrence: RecurrenceIn | None = None


class AlertPatch(BaseModel):
    type: AlertType | None = None
    severity: Severity | None = None
    title: LocalizedIn | None = None
    body: LocalizedIn | None = None
    source: SourceIn | None = None
    published_at: datetime | None = None
    valid_from: datetime | None = None
    valid_until: datetime | None = None
    geometry: dict[str, Any] | None = None
    trail_ids: list[uuid.UUID] | None = Field(default=None, max_length=100)
    area_ids: list[uuid.UUID] | None = Field(default=None, max_length=100)
    # An explicit `null` removes the recurrence.
    recurrence: RecurrenceIn | None = None


class AlertOut(BaseModel):
    id: uuid.UUID
    type: AlertType
    severity: Severity
    title: LocalizedOut
    body: LocalizedOut
    source: SourceOut
    published_at: datetime
    valid_from: datetime
    valid_until: datetime | None
    geometry: dict[str, Any]
    trail_ids: list[uuid.UUID]
    area_ids: list[uuid.UUID]
    recurrence: RecurrenceOut | None = None
    # Computed now (Romania time): not expired, inside the validity and, if yearly, in the window.
    active_now: bool
    updated_at: datetime


class AlertList(BaseModel):
    items: list[AlertOut]
