"""/api/v1/feedback-notes: the team's testing notes (administrators only)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.ratelimit import rate_limit
from montaro_api.core.security import CurrentUser, require_roles
from montaro_api.modules.feedback_notes import service
from montaro_api.modules.feedback_notes.schemas import (
    FeedbackNoteIn,
    FeedbackNoteOut,
    FeedbackNotePage,
    FeedbackNoteUpdate,
    NoteStatus,
)

router = APIRouter(prefix="/feedback-notes", tags=["feedback_notes"])

Db = Annotated[Database, Depends(get_db)]
Admin = Annotated[CurrentUser, Depends(require_roles("admin"))]


@router.post(
    "",
    response_model=FeedbackNoteOut,
    status_code=201,
    dependencies=[Depends(rate_limit("feedback_notes", 30, 60))],
    responses={429: {"description": "rate_limited"}},
)
async def create(payload: FeedbackNoteIn, db: Db, current: Admin) -> FeedbackNoteOut:
    """Saves a note written from a page of the app, with that page's address."""
    doc = await service.create_note(db, current.id, payload)
    return await service.get_note(db, doc["_id"])


@router.get("", response_model=FeedbackNotePage)
async def list_notes(
    db: Db,
    _: Admin,
    page: Annotated[PageParams, Depends(page_params)],
    status: Annotated[NoteStatus | None, Query()] = None,
) -> FeedbackNotePage:
    """Notes, newest first, optionally only those with one status."""
    return await service.list_notes(db, status, page)


@router.patch(
    "/{note_id}", response_model=FeedbackNoteOut, responses={404: {"description": "not_found"}}
)
async def update(
    note_id: uuid.UUID, payload: FeedbackNoteUpdate, db: Db, _: Admin
) -> FeedbackNoteOut:
    """Changes the status of a note and the link to the issue made from it."""
    return await service.update_note(db, note_id, payload)
