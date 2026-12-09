import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from montaro_api.core.pagination import Page

NoteType = Literal["bug", "idea", "other"]
NoteStatus = Literal["nou", "preluat", "rezolvat", "respins"]

Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)]


class NoteContext(BaseModel):
    locale: Short | None = None
    theme: Short | None = None
    viewport: Short | None = None
    user_agent: Annotated[str, StringConstraints(max_length=500)] | None = None


class FeedbackNoteIn(BaseModel):
    type: NoteType = "bug"
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]
    url: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    page_title: Short | None = None
    context: NoteContext = Field(default_factory=NoteContext)


class FeedbackNoteUpdate(BaseModel):
    status: NoteStatus | None = None
    issue_url: (
        Annotated[
            str,
            StringConstraints(strip_whitespace=True, max_length=500, pattern=r"^https?://\S+$"),
        ]
        | None
    ) = None


class Author(BaseModel):
    id: uuid.UUID
    display_name: str | None


class FeedbackNoteOut(BaseModel):
    id: uuid.UUID
    type: NoteType
    text: str
    url: str
    page_title: str | None
    context: NoteContext
    author: Author
    status: NoteStatus
    issue_url: str | None
    created_at: datetime
    updated_at: datetime


FeedbackNotePage = Page[FeedbackNoteOut]
