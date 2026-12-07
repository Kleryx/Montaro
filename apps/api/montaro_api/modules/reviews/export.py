"""Personal data export: the user's reviews and the reviews they marked helpful."""

import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.reviews.schema import REVIEW_HELPFUL, REVIEWS


def _iso(value: Any) -> str:
    return str(value.isoformat().replace("+00:00", "Z"))


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    reviews = [r async for r in db[REVIEWS].find({"user_id": user_id}).sort("created_at", 1)]
    slugs = {
        t["_id"]: t["slug"]
        async for t in db[m.TRAILS].find(
            {"_id": {"$in": [r["trail_id"] for r in reviews]}}, {"slug": 1}
        )
    }
    marked = [h async for h in db[REVIEW_HELPFUL].find({"user_id": user_id}).sort("created_at", 1)]
    return {
        "reviews": [
            {
                "id": str(r["_id"]),
                "trail_id": str(r["trail_id"]),
                "trail_slug": slugs.get(r["trail_id"]),
                "rating": r["rating"],
                "text": r["text"],
                "hiked_on": r["hiked_on"],
                "status": r["status"],
                "helpful_count": r["helpful_count"],
                "created_at": _iso(r["created_at"]),
                "updated_at": _iso(r["updated_at"]),
            }
            for r in reviews
        ],
        "review_helpful": [
            {"review_id": str(h["review_id"]), "created_at": _iso(h["created_at"])} for h in marked
        ],
    }
