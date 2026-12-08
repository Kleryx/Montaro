"""POST /api/v1/osm-notes."""

from typing import Annotated

from fastapi import APIRouter, Depends

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.osm_notes import service
from montaro_api.modules.osm_notes.schemas import OsmNoteIn, OsmNoteOut

router = APIRouter(prefix="/osm-notes", tags=["osm_notes"])


@router.post(
    "",
    response_model=OsmNoteOut,
    status_code=201,
    responses={
        422: {"description": "validation_error, personal_data_not_allowed"},
        429: {"description": "rate_limited"},
        502: {"description": "provider_unavailable"},
        503: {"description": "provider_not_configured"},
    },
)
async def create(
    payload: OsmNoteIn,
    db: Annotated[Database, Depends(get_db)],
    current: Annotated[CurrentUser, Depends(get_current_user)],
) -> OsmNoteOut:
    """Sends a public, anonymous note to OpenStreetMap (at most 3 per day per user)."""
    return await service.create_note(db, current.id, payload)
