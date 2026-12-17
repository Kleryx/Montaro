"""Favourites of any kind: trails (kept in `saved_trails`) and places."""

import uuid
from typing import Literal

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.modules.favorites.schema import FAVORITE_PLACES
from montaro_api.modules.favorites.schemas import FavoriteIds, FavoritePlace, FavoritePlacePage
from montaro_api.modules.saved_trails import service as saved_trails

Kind = Literal["trail", "place"]
MAX_PLACES = 2000


def _uuid(raw: str) -> uuid.UUID:
    try:
        return uuid.UUID(raw)
    except ValueError as exc:
        raise AppError("not_found", 404, "Not found.") from exc


async def ids(db: Database, user_id: uuid.UUID) -> FavoriteIds:
    places = [
        r["poi_id"] async for r in db[FAVORITE_PLACES].find({"user_id": user_id}, {"poi_id": 1})
    ]
    active = {
        p["_id"]
        async for p in db[m.POIS].find({"_id": {"$in": places}, "status": "active"}, {"_id": 1})
    }
    return FavoriteIds(
        trails=await saved_trails.saved_ids(db, user_id),
        places=[str(p) for p in places if p in active],
    )


async def add(db: Database, user_id: uuid.UUID, kind: Kind, raw_id: str) -> None:
    """Idempotent: adding twice keeps one favourite and the first date."""
    item_id = _uuid(raw_id)
    if kind == "trail":
        await saved_trails.save(db, user_id, item_id)
        return
    if await db[m.POIS].count_documents({"_id": item_id, "status": "active"}, limit=1) == 0:
        raise AppError("not_found", 404, "Place not found.")
    key = {"user_id": user_id, "poi_id": item_id}
    if await db[FAVORITE_PLACES].count_documents(key, limit=1):
        return
    if await db[FAVORITE_PLACES].count_documents({"user_id": user_id}) >= MAX_PLACES:
        raise AppError(
            "favorites_limit_reached",
            422,
            f"You can have at most {MAX_PLACES} favourite places.",
            {"limit": MAX_PLACES},
        )
    await db[FAVORITE_PLACES].update_one(
        key, {"$setOnInsert": {"_id": uuid.uuid4(), "saved_at": m.now()}}, upsert=True
    )


async def remove(db: Database, user_id: uuid.UUID, kind: Kind, raw_id: str) -> None:
    item_id = _uuid(raw_id)
    if kind == "trail":
        await saved_trails.unsave(db, user_id, item_id)
        return
    await db[FAVORITE_PLACES].delete_one({"user_id": user_id, "poi_id": item_id})


async def places(db: Database, user_id: uuid.UUID) -> FavoritePlacePage:
    """Newest first; a place that is gone or retired is left out."""
    rows = [
        r
        async for r in db[FAVORITE_PLACES]
        .find({"user_id": user_id})
        .sort([("saved_at", -1), ("_id", -1)])
        .limit(MAX_PLACES)
    ]
    pois = {
        p["_id"]: p
        async for p in db[m.POIS].find(
            {"_id": {"$in": [r["poi_id"] for r in rows]}, "status": "active"}
        )
    }
    items = []
    for r in rows:
        poi = pois.get(r["poi_id"])
        if poi is None:
            continue
        ele = poi.get("ele_m")
        items.append(
            FavoritePlace(
                id=str(poi["_id"]),
                category=poi.get("category") or "unknown",
                name=poi.get("name"),
                ele_m=round(ele) if isinstance(ele, (int, float)) else None,
                saved_at=r["saved_at"],
            )
        )
    return FavoritePlacePage(items=items)
