"""Saved trails of the logged-in user: save, unsave, list and ids."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.saved_trails import service
from montaro_api.modules.saved_trails.schemas import SavedTrailIds, SavedTrailPage
from montaro_api.modules.trails.router import request_locale

router = APIRouter(prefix="/me/saved-trails", tags=["saved_trails"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]


@router.get("/ids", response_model=SavedTrailIds)
async def ids(db: Db, user: User) -> SavedTrailIds:
    return SavedTrailIds(ids=await service.saved_ids(db, user.id))


@router.get("", response_model=SavedTrailPage)
async def list_(
    db: Db,
    user: User,
    page: Annotated[PageParams, Depends(page_params)],
    locale: Annotated[str, Depends(request_locale)],
) -> SavedTrailPage:
    return await service.list_saved(db, user.id, page, locale)


@router.put("/{trail_id}", status_code=204)
async def save(trail_id: uuid.UUID, db: Db, user: User) -> Response:
    await service.save(db, user.id, trail_id)
    return Response(status_code=204)


@router.delete("/{trail_id}", status_code=204)
async def unsave(trail_id: uuid.UUID, db: Db, user: User) -> Response:
    await service.unsave(db, user.id, trail_id)
    return Response(status_code=204)
