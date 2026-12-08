"""Collections of trails and plans: `/api/v1/collections`."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user, get_current_user_optional
from montaro_api.modules.collections import service
from montaro_api.modules.collections.schemas import (
    Collection,
    CollectionCreate,
    CollectionPage,
    CollectionPatch,
    CollectionSummary,
    ItemsReplace,
)
from montaro_api.modules.trails.router import request_locale

router = APIRouter(prefix="/collections", tags=["collections"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
MaybeUser = Annotated[CurrentUser | None, Depends(get_current_user_optional)]
Locale = Annotated[str, Depends(request_locale)]


@router.get("", response_model=CollectionPage)
async def list_(  # noqa: PLR0913 - one argument per documented parameter
    db: Db,
    user: User,
    page: Annotated[PageParams, Depends(page_params)],
    contains_type: Literal["trail", "plan"] | None = None,
    contains_id: uuid.UUID | None = None,
) -> CollectionPage:
    """The collections of the logged-in user, newest first. With `contains_type` and
    `contains_id` every summary also says whether it holds that item."""
    contains = (contains_type, contains_id) if contains_type and contains_id else None
    return await service.list_collections(db, user.id, page, contains)


@router.post(
    "",
    response_model=CollectionSummary,
    status_code=201,
    responses={422: {"description": "validation_error or collection_limit_reached"}},
)
async def create(body: CollectionCreate, db: Db, user: User) -> CollectionSummary:
    return await service.create(db, user.id, body)


@router.get(
    "/{collection_id}", response_model=Collection, responses={404: {"description": "not_found"}}
)
async def read(collection_id: uuid.UUID, db: Db, user: MaybeUser, locale: Locale) -> Collection:
    """The owner reads any of theirs; anyone reads a `link` or `public` collection."""
    return await service.get(db, collection_id, user.id if user else None, locale)


@router.patch("/{collection_id}", response_model=CollectionSummary)
async def patch(
    collection_id: uuid.UUID, body: CollectionPatch, db: Db, user: User
) -> CollectionSummary:
    return await service.update(db, user.id, collection_id, body)


@router.delete("/{collection_id}", status_code=204)
async def delete(collection_id: uuid.UUID, db: Db, user: User) -> Response:
    await service.delete(db, user.id, collection_id)
    return Response(status_code=204)


@router.put(
    "/{collection_id}/items",
    response_model=CollectionSummary,
    responses={422: {"description": "validation_error or collection_item_not_found"}},
)
async def replace_items(
    collection_id: uuid.UUID, body: ItemsReplace, db: Db, user: User
) -> CollectionSummary:
    """Replaces the whole list of items (at most 200), in the order sent."""
    return await service.replace_items(db, user.id, collection_id, body)
