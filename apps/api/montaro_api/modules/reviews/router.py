"""Trail reviews: list with summary, create/update/delete one's own, mark helpful."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user, get_current_user_optional
from montaro_api.modules.reviews import service
from montaro_api.modules.reviews.schemas import HelpfulOut, Review, ReviewIn, ReviewPage, Sort
from montaro_api.modules.trust.dependencies import require_trust_quota
from montaro_api.modules.trust.service import TrustQuota

router = APIRouter(tags=["reviews"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Quota = Annotated[TrustQuota, Depends(require_trust_quota("review"))]


@router.get("/trails/{slug}/reviews", response_model=ReviewPage)
async def list_(
    slug: str,
    db: Db,
    page: Annotated[PageParams, Depends(page_params)],
    viewer: Annotated[CurrentUser | None, Depends(get_current_user_optional)],
    sort: Annotated[Sort, Query()] = "recent",
) -> ReviewPage:
    return await service.list_reviews(db, slug, page, sort, viewer.id if viewer else None)


@router.put("/trails/{slug}/reviews/me", response_model=Review)
async def upsert(slug: str, payload: ReviewIn, db: Db, current: User, quota: Quota) -> Review:
    await service.require_verified(db, current.id)
    return await service.upsert_review(db, current.id, slug, payload, quota)


@router.delete("/trails/{slug}/reviews/me", status_code=204)
async def delete(slug: str, db: Db, current: User) -> Response:
    await service.delete_own_review(db, current.id, slug)
    return Response(status_code=204)


@router.post("/reviews/{review_id}/helpful", response_model=HelpfulOut)
async def helpful(review_id: uuid.UUID, db: Db, current: User) -> HelpfulOut:
    await service.require_verified(db, current.id)
    return HelpfulOut(helpful_count=await service.mark_helpful(db, current.id, review_id))
