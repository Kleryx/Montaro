"""Request and response models of the marking reports module."""

import uuid
from datetime import date, datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field

Kind = Literal["missing", "damaged", "confusing", "painted_over", "other"]
Status = Literal["open", "forwarded", "fixed", "rejected"]


class MarkingReportIn(BaseModel):
    trail_id: uuid.UUID | None = None
    geometry: dict[str, Any]
    kind: Kind
    text: Annotated[str | None, Field(max_length=500)] = None
    observed_on: date


class PublicMarkingReport(BaseModel):
    """What everybody sees: never the author, the status or the editors' note."""

    id: uuid.UUID
    trail_id: uuid.UUID | None
    geometry: dict[str, Any]
    kind: Kind
    text: str | None
    observed_on: date
    photos_count: int
    created_at: datetime


class PublicMarkingReportList(BaseModel):
    items: list[PublicMarkingReport]


class AdminMarkingReport(PublicMarkingReport):
    status: Status
    note: str | None
    trail_name: str | None
    updated_at: datetime


class AdminMarkingReportList(BaseModel):
    items: list[AdminMarkingReport]


class StatusPatch(BaseModel):
    status: Status
    note: Annotated[str | None, Field(max_length=500)] = None
