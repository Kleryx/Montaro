"""FastAPI dependencies for the modules that sell a feature or a limit.

The API decides, not the web: an endpoint of a Plus feature declares `require_feature(...)`, so a
direct call (curl, the mobile app, a modified client) gets the same `402 plan_required`.
"""

from collections.abc import Awaitable, Callable
from typing import Annotated

from fastapi import Depends, Request
from redis.asyncio import Redis

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.redis import redis_client
from montaro_api.core.security import CurrentUser, get_current_user, get_current_user_optional
from montaro_api.modules.entitlements import plans, service
from montaro_api.modules.entitlements.schemas import Entitlements


async def current_entitlements(
    db: Annotated[Database, Depends(get_db)],
    user: Annotated[CurrentUser | None, Depends(get_current_user_optional)],
) -> Entitlements:
    """Entitlements of the caller; anonymous visitors are on the free plan."""
    return await service.entitlements_of(db, user.id if user else None)


def require_feature(feature: str) -> Callable[..., Awaitable[Entitlements]]:
    """`402 plan_required` (with the plan that includes it) unless the caller's plan has it."""
    if feature not in plans.FEATURE_MIN_PLAN:
        raise ValueError(f"Unknown feature: {feature}")

    async def dependency(
        user: Annotated[CurrentUser, Depends(get_current_user)],
        db: Annotated[Database, Depends(get_db)],
    ) -> Entitlements:
        ent = await service.entitlements_of(db, user.id)
        service.ensure_feature(ent, feature)
        return ent

    return dependency


async def limit_of(db: Database, user: CurrentUser | None, name: str) -> int | None:
    """The caller's limit `name` (`None` is no limit); for `*_max` caps, with
    `service.ensure_below_cap`."""
    if name not in plans.LIMITS:
        raise ValueError(f"Unknown limit: {name}")
    return (await service.entitlements_of(db, user.id if user else None)).limits[name]


def enforce_limit(name: str) -> Callable[..., Awaitable[None]]:
    """Counts one use of a `*_per_day` or `*_per_month` limit in Redis; `429 plan_limit_reached`
    past the limit of the caller's plan."""
    if name not in plans.LIMITS:
        raise ValueError(f"Unknown limit: {name}")

    async def dependency(
        request: Request,
        ent: Annotated[Entitlements, Depends(current_entitlements)],
        redis: Annotated[Redis, Depends(redis_client)],
        user: Annotated[CurrentUser | None, Depends(get_current_user_optional)],
    ) -> None:
        identity = service.client_identity(request, user.id if user else None)
        await service.consume(redis, ent, name, identity)

    return dependency


def _unknown_feature(feature: str) -> AppError:
    return AppError("not_found", 404, "Unknown feature.", {"feature": feature})
