"""Favourites of the logged-in user: `/me/favorites`, for trails and places alike."""

from typing import Annotated

from fastapi import APIRouter, Depends, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.favorites import service
from montaro_api.modules.favorites.schemas import FavoriteIds, FavoritePlacePage

router = APIRouter(prefix="/me/favorites", tags=["favorites"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]


@router.get("/ids", response_model=FavoriteIds)
async def ids(db: Db, user: User) -> FavoriteIds:
    return await service.ids(db, user.id)


@router.get("/places", response_model=FavoritePlacePage)
async def places(db: Db, user: User) -> FavoritePlacePage:
    return await service.places(db, user.id)


@router.put("/{kind}/{item_id}", status_code=204)
async def add(kind: service.Kind, item_id: str, db: Db, user: User) -> Response:
    await service.add(db, user.id, kind, item_id)
    return Response(status_code=204)


@router.delete("/{kind}/{item_id}", status_code=204)
async def remove(kind: service.Kind, item_id: str, db: Db, user: User) -> Response:
    await service.remove(db, user.id, kind, item_id)
    return Response(status_code=204)
