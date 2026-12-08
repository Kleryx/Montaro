import uuid
from datetime import date

from pydantic import BaseModel


class OptInIn(BaseModel):
    enabled: bool


class OptInOut(BaseModel):
    enabled: bool


class InsightRow(BaseModel):
    area_id: uuid.UUID
    area_name: str | None
    trail_id: uuid.UUID
    trail_name: str | None
    week_start: date
    visits: int
    users: int


class InsightsOut(BaseModel):
    # The smallest number of distinct users a published row can stand for.
    min_users: int
    items: list[InsightRow]
