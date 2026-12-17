"""Response models of the favourites module."""

from datetime import datetime

from pydantic import BaseModel


class FavoriteIds(BaseModel):
    trails: list[str]
    places: list[str]


class FavoritePlace(BaseModel):
    id: str
    category: str
    name: str | None
    ele_m: int | None
    saved_at: datetime


class FavoritePlacePage(BaseModel):
    items: list[FavoritePlace]
