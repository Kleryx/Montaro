"""Request and response models of the export module."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

ExportStatus = Literal["queued", "running", "ready", "failed", "expired"]


class ExportQueued(BaseModel):
    export_id: str
    status: Literal["queued"]


class ExportItem(BaseModel):
    id: str
    status: ExportStatus
    created_at: datetime
    expires_at: datetime | None
    download_url: str | None


class ExportList(BaseModel):
    items: list[ExportItem]
