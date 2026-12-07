"""Account deletion: the user's reviews (with their helpful marks) and the user's own helpful
marks on other reviews, whose counts go down."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.reviews.schema import REVIEW_HELPFUL, REVIEWS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    ids = [r["_id"] async for r in db[REVIEWS].find({"user_id": user_id}, {"_id": 1})]
    if ids:
        await db[REVIEW_HELPFUL].delete_many({"review_id": {"$in": ids}})
        await db[REVIEWS].delete_many({"_id": {"$in": ids}})
    marked = [h async for h in db[REVIEW_HELPFUL].find({"user_id": user_id}, {"review_id": 1})]
    for mark in marked:
        deleted = await db[REVIEW_HELPFUL].delete_one({"_id": mark["_id"]})
        if deleted.deleted_count:
            await db[REVIEWS].update_one(
                {"_id": mark["review_id"], "helpful_count": {"$gt": 0}},
                {"$inc": {"helpful_count": -1}},
            )
