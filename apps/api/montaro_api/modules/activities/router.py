"""Recorded activities: `/api/v1/activities`."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Query, Response, UploadFile

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import Page, PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.activities import importers, service
from montaro_api.modules.activities.schemas import (
    Activity,
    ActivityCreate,
    ActivityPatch,
    ActivitySummary,
    ActivityType,
)
from montaro_api.modules.trails.router import request_locale

router = APIRouter(prefix="/activities", tags=["activities"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Locale = Annotated[str, Depends(request_locale)]

_NOT_FOUND: dict[int | str, dict[str, str]] = {404: {"description": "not_found"}}


@router.post(
    "",
    response_model=Activity,
    status_code=201,
    responses={
        200: {"description": "The same client_id was already saved: the existing activity."},
        422: {"description": "validation_error or too_few_points"},
    },
)
async def create(
    body: ActivityCreate, response: Response, db: Db, user: User, locale: Locale
) -> Activity:
    """Saves a recorded track. Private unless `visibility` says otherwise."""
    activity, created = await service.create(db, user.id, body, locale)
    response.status_code = 201 if created else 200
    return activity


@router.post(
    "/import",
    response_model=Activity,
    status_code=201,
    responses={
        409: {"description": "duplicate_activity (`details.activity_id`)"},
        413: {"description": "payload_too_large (more than 25 MB)"},
        422: {"description": "invalid_file, missing_timestamps or too_few_points"},
    },
)
async def import_file(
    file: Annotated[UploadFile, File()], db: Db, user: User, locale: Locale
) -> Activity:
    """Imports a GPX, FIT or TCX file (max 25 MB) as a private activity."""
    data = await file.read(importers.MAX_IMPORT_BYTES + 1)
    return await service.import_file(db, user.id, file.filename, data, locale)


@router.get("", response_model=Page[ActivitySummary])
async def list_(
    db: Db,
    user: User,
    page: Annotated[PageParams, Depends(page_params)],
    year: Annotated[int | None, Query(ge=1970, le=2100)] = None,
    type: Annotated[ActivityType | None, Query()] = None,  # noqa: A002 - the query parameter
) -> Page[ActivitySummary]:
    """The activities of the user, most recent first."""
    items, next_cursor = await service.list_activities(db, user.id, page, year, type)
    return Page[ActivitySummary](items=items, next_cursor=next_cursor)


@router.get("/{activity_id:uuid}", response_model=Activity, responses=_NOT_FOUND)
async def read(activity_id: uuid.UUID, db: Db, user: User, locale: Locale) -> Activity:
    """Own activities; those of others only when `link` or `public` (else `404`)."""
    return await service.get(db, user.id, activity_id, locale)


@router.patch("/{activity_id:uuid}", response_model=Activity, responses=_NOT_FOUND)
async def patch(
    activity_id: uuid.UUID, body: ActivityPatch, db: Db, user: User, locale: Locale
) -> Activity:
    return await service.update(db, user.id, activity_id, body, locale)


@router.delete("/{activity_id:uuid}", status_code=204, responses=_NOT_FOUND)
async def delete(activity_id: uuid.UUID, db: Db, user: User) -> Response:
    await service.delete(db, user.id, activity_id)
    return Response(status_code=204)
