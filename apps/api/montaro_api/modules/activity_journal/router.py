"""`GET /activities/{id}/journal.pdf`: the owner's printable journal, in the user's language."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.activity_journal import service

router = APIRouter(prefix="/activities", tags=["activity_journal"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]


@router.get(
    "/{activity_id:uuid}/journal.pdf",
    response_class=Response,
    responses={
        200: {"content": {"application/pdf": {}}},
        404: {"description": "not_found"},
        503: {"description": "pdf_not_available"},
    },
)
async def journal(activity_id: uuid.UUID, db: Db, user: User) -> Response:
    pdf, name = await service.journal_pdf(db, user.id, activity_id, user.locale)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store"},
    )
