from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class Achievement(BaseModel):
    id: str
    group: str
    tier: Literal["bronze", "silver", "gold", "platinum", "diamond", "special"]
    unit: Literal["count", "km", "m", "h", "weeks", "months", "years"]
    target: float
    current: float
    unlocked_at: datetime | None
    is_new: bool


class Achievements(BaseModel):
    unlocked: int
    total: int
    items: list[Achievement]
