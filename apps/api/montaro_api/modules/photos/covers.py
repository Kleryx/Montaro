"""Cover photos of trails (#638).

The cover is the photo an editor chose, while it is still visible and still belongs to the trail.
Without such a choice, it is the most recent visible photo of the trail. Without any visible
photo, there is no cover: nothing generic stands in for it.
"""

import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.photos.schema import PHOTOS, TRAIL_COVERS
from montaro_api.modules.photos.schemas import Author, Cover
from montaro_api.modules.photos.service import _credit, _urls


# The trails a photo belongs to: its target when it is a trail, plus the trails it is linked to.
_TRAILS_OF: Document = {
    "$setUnion": [
        {"$cond": [{"$eq": ["$target_type", "trail"]}, ["$target_id"], []]},
        {
            "$map": {
                "input": {
                    "$filter": {
                        "input": {"$ifNull": ["$links", []]},
                        "as": "link",
                        "cond": {"$eq": ["$$link.type", "trail"]},
                    }
                },
                "as": "link",
                "in": "$$link.id",
            }
        },
    ]
}


def _trails_of(photo: Document) -> set[Any]:
    trails = {link["id"] for link in photo.get("links") or [] if link.get("type") == "trail"}
    if photo.get("target_type") == "trail":
        trails.add(photo["target_id"])
    return trails


async def covers_for(db: Database, trail_ids: list[Any]) -> dict[Any, Cover]:
    """The cover of each trail that has one, in three queries whatever the number of trails."""
    if not trail_ids:
        return {}
    chosen = {
        doc["_id"]: doc["photo_id"]
        async for doc in db[TRAIL_COVERS].find({"_id": {"$in": trail_ids}})
    }
    photos: dict[Any, tuple[Document, bool]] = {}
    if chosen:
        async for photo in db[PHOTOS].find(
            {"_id": {"$in": list(chosen.values())}, "status": "visible"}
        ):
            for trail_id in _trails_of(photo):
                if chosen.get(trail_id) == photo["_id"]:
                    photos[trail_id] = (photo, True)
    rest = [trail_id for trail_id in trail_ids if trail_id not in photos]
    if rest:
        # An imported photo is also a photo of every trail it is linked to (#747).
        pipeline: list[Document] = [
            {
                "$match": {
                    "status": "visible",
                    "$or": [
                        {"target_type": "trail", "target_id": {"$in": rest}},
                        {"links": {"$elemMatch": {"type": "trail", "id": {"$in": rest}}}},
                    ],
                }
            },
            {"$sort": {"created_at": -1, "_id": -1}},
            {"$set": {"trail_ids": _TRAILS_OF}},
            {"$unwind": "$trail_ids"},
            {"$match": {"trail_ids": {"$in": rest}}},
            {"$group": {"_id": "$trail_ids", "photo": {"$first": "$$ROOT"}}},
        ]
        async for row in await db[PHOTOS].aggregate(pipeline):
            photos[row["_id"]] = (row["photo"], False)
    if not photos:
        return {}
    author_ids = list({photo["author_id"] for photo, _ in photos.values()})
    names = {
        user["_id"]: user.get("display_name") or ""
        async for user in db[m.USERS].find({"_id": {"$in": author_ids}}, {"display_name": 1})
    }
    return {
        trail_id: Cover(
            photo_id=photo["_id"],
            urls=_urls(photo["_id"]),
            alt_text=photo.get("alt_text"),
            author=Author(id=photo["author_id"], display_name=names.get(photo["author_id"], "")),
            chosen=is_chosen,
            credit=_credit(photo.get("credit")),
        )
        for trail_id, (photo, is_chosen) in photos.items()
    }


async def cover_for(db: Database, trail_id: Any) -> Cover | None:
    return (await covers_for(db, [trail_id])).get(trail_id)


async def set_cover(
    db: Database, trail_id: Any, photo_id: uuid.UUID, editor_id: uuid.UUID
) -> Cover:
    """Makes a visible photo of this trail its cover; anything else answers 422."""
    photo = await db[PHOTOS].find_one(
        {
            "_id": photo_id,
            "status": "visible",
            "$or": [
                {"target_type": "trail", "target_id": trail_id},
                {"links": {"$elemMatch": {"type": "trail", "id": trail_id}}},
            ],
        },
        {"_id": 1},
    )
    if photo is None:
        raise AppError(
            "invalid_photo", 422, "The photo is not a visible photo of this trail.",
            {"fields": [{"field": "photo_id", "issue": "invalid"}]},
        )  # fmt: skip
    await db[TRAIL_COVERS].replace_one(
        {"_id": trail_id},
        {"_id": trail_id, "photo_id": photo_id, "set_by": editor_id, "set_at": m.now()},
        upsert=True,
    )
    cover = await cover_for(db, trail_id)
    if cover is None:  # the photo was hidden in between
        raise AppError("invalid_photo", 422, "The photo is not a visible photo of this trail.")
    return cover


async def clear_cover(db: Database, trail_id: Any) -> Cover | None:
    """Drops the editor's choice: the cover is again the most recent visible photo, or none."""
    await db[TRAIL_COVERS].delete_one({"_id": trail_id})
    return await cover_for(db, trail_id)
