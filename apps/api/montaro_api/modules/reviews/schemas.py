"""Request and response models of the reviews module."""

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictInt

from montaro_api.modules.entitlements.schemas import PlanBadge

Sort = Literal["recent", "helpful"]
MAX_TEXT = 2000


class ReviewIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rating: Annotated[StrictInt, Field(ge=1, le=5)]
    text: Annotated[str, Field(max_length=MAX_TEXT)] = ""
    hiked_on: date


class ReviewAuthor(BaseModel):
    id: str
    display_name: str
    # Only when the author chose to show it to others.
    badge: PlanBadge | None = None


class Review(BaseModel):
    id: str
    author: ReviewAuthor
    rating: int
    text: str
    hiked_on: str
    helpful_count: int
    created_at: datetime
    updated_at: datetime


class ReviewSummary(BaseModel):
    count: int
    average: float | None
    distribution: dict[str, int]


class ReviewPage(BaseModel):
    items: list[Review]
    next_cursor: str | None
    summary: ReviewSummary


class HelpfulOut(BaseModel):
    helpful_count: int
