"""Response models of the saved trails module."""

from datetime import datetime

from pydantic import BaseModel

from montaro_api.modules.trails.schemas import TrailSummary


class SavedTrail(BaseModel):
    trail: TrailSummary
    saved_at: datetime


class SavedTrailPage(BaseModel):
    items: list[SavedTrail]
    next_cursor: str | None


class SavedTrailIds(BaseModel):
    ids: list[str]
