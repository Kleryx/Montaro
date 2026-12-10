"""`GET /me/entitlements`: the caller's plan, features and limits, and a probe per feature."""

from typing import Annotated

from fastapi import APIRouter, Depends

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.entitlements import plans, service
from montaro_api.modules.entitlements.deps import _unknown_feature
from montaro_api.modules.entitlements.schemas import Entitlements, FeatureAccess

router = APIRouter(tags=["entitlements"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]


@router.get("/me/entitlements", response_model=Entitlements)
async def my_entitlements(db: Db, user: User) -> Entitlements:
    return await service.entitlements_of(db, user.id)


@router.get("/me/entitlements/{feature}", response_model=FeatureAccess)
async def feature_access(feature: str, db: Db, user: User) -> FeatureAccess:
    """`200` when the plan includes `feature`, else `402 plan_required`: the same check, made on
    the server, that every endpoint of a Plus feature makes."""
    if feature not in plans.FEATURE_MIN_PLAN:
        raise _unknown_feature(feature)
    ent = await service.entitlements_of(db, user.id)
    service.ensure_feature(ent, feature)
    return FeatureAccess(feature=feature, plan=ent.plan)
