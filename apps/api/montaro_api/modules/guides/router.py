"""Verified mountain guides: `/api/v1/me/guide-profile` and `/api/v1/guides`."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import Page, PageParams, page_params
from montaro_api.core.security import CurrentUser, require_roles
from montaro_api.modules.guides import service
from montaro_api.modules.guides.schemas import GuideProfile, GuideProfileIn, GuideSummary

router = APIRouter(tags=["guides"])

Db = Annotated[Database, Depends(get_db)]
Guide = Annotated[CurrentUser, Depends(require_roles("guide"))]


@router.put(
    "/me/guide-profile",
    response_model=GuideProfile,
    responses={403: {"description": "forbidden: the user does not hold the `guide` role"}},
)
async def put_profile(body: GuideProfileIn, db: Db, user: Guide) -> GuideProfile:
    """Creates or replaces the caller's guide profile. Private unless `public` is true."""
    return await service.put_profile(db, user.id, body)


@router.get("/guides", response_model=Page[GuideSummary])
async def list_guides(
    db: Db,
    page: Annotated[PageParams, Depends(page_params)],
    area_id: Annotated[uuid.UUID | None, Query()] = None,
) -> Page[GuideSummary]:
    """Public profiles of guides with an active `guide` role, by name."""
    items, next_cursor = await service.list_guides(db, area_id, page)
    return Page[GuideSummary](items=items, next_cursor=next_cursor)


@router.get(
    "/guides/{user_id}", response_model=GuideProfile, responses={404: {"description": "not_found"}}
)
async def read_guide(user_id: uuid.UUID, db: Db) -> GuideProfile:
    return await service.get_guide(db, user_id)
