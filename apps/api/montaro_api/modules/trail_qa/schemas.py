"""Request and response models of the trail_qa module."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints

Badge = Literal["park_admin", "hut_keeper", "guide"]

QuestionText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=10, max_length=500)
]
AnswerText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]


class QuestionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: QuestionText


class AnswerIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: AnswerText


class Author(BaseModel):
    id: str
    display_name: str


class Answer(BaseModel):
    id: str
    author: Author
    author_badge: Badge | None
    text: str
    created_at: datetime


class Question(BaseModel):
    id: str
    author: Author
    text: str
    created_at: datetime
    answers: list[Answer]


class QuestionPage(BaseModel):
    items: list[Question]
    next_cursor: str | None
