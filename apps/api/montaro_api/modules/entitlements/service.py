"""Which plan a user is on and what it allows. The only module that reads `billing`."""

import uuid
from collections.abc import Collection
from dataclasses import dataclass
from datetime import UTC, datetime

from fastapi import Request
from redis.asyncio import Redis
from redis.exceptions import RedisError

from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.modules.billing.service import active_subscription
from montaro_api.modules.entitlements import plans
from montaro_api.modules.entitlements.schemas import Entitlements, PlanBadge
from montaro_api.modules.privacy.service import public_badge_user_ids


def free_entitlements() -> Entitlements:
    return Entitlements(
        plan=plans.FREE,
        features=plans.features_of(plans.FREE),
        limits=plans.limits_of(plans.FREE),
        valid_until=None,
        badge=_badge(plans.FREE),
    )


def _badge(plan: str) -> PlanBadge | None:
    badge = plans.badge_of(plan)
    return PlanBadge(**badge) if badge else None


async def public_badges(
    db: Database, user_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, PlanBadge]:
    """The badge of each user who chose to show it to others and is on a plan that has one.

    Users who did not opt in are left out: their plan is never exposed to anyone else.
    """
    result: dict[uuid.UUID, PlanBadge] = {}
    for user_id in await public_badge_user_ids(db, user_ids):
        badge = _badge((await entitlements_of(db, user_id)).plan)
        if badge:
            result[user_id] = badge
    return result


async def entitlements_of(db: Database, user_id: uuid.UUID | None) -> Entitlements:
    """Plan, features, limits and expiry of a user; without an active subscription (or trial),
    and for anonymous visitors, the free plan."""
    sub = await active_subscription(db, user_id) if user_id else None
    if sub is None:
        return free_entitlements()
    plan = plans.BILLING_PLAN_TO_PLAN.get(str(sub.get("plan_id")), plans.DEFAULT_PAID_PLAN)
    return Entitlements(
        plan=plan,
        features=plans.features_of(plan),
        limits=plans.limits_of(plan),
        valid_until=sub.get("current_period_end"),
        badge=_badge(plan),
        source=sub.get("source"),
    )


def ensure_feature(ent: Entitlements, feature: str) -> None:
    """Raises `402 plan_required` when the plan lacks `feature`. Unknown features are a bug."""
    if feature not in plans.FEATURE_MIN_PLAN:
        raise ValueError(f"Unknown feature: {feature}")
    if feature not in ent.features:
        raise plan_required(feature)


def plan_required(feature: str) -> AppError:
    return AppError(
        "plan_required",
        402,
        "This feature needs a higher plan.",
        {"feature": feature, "required_plan": plans.required_plan(feature)},
    )


def ensure_below_cap(ent: Entitlements, name: str, current: int) -> None:
    """For `*_max` limits: raises `402 plan_required` when `current` already reached the cap."""
    cap = ent.limits[name]
    if cap is not None and current >= cap:
        raise AppError(
            "plan_required",
            402,
            "The limit of your plan is reached.",
            {"limit": name, "value": cap, "plan": ent.plan},
        )


def _window(name: str, now: datetime) -> tuple[str, int]:
    """Bucket label and seconds left in it, for a `_per_day` or `_per_month` limit."""
    if name.endswith("_per_day"):
        end = datetime(now.year, now.month, now.day, tzinfo=UTC).timestamp() + 86400
        return now.strftime("%Y%m%d"), int(end - now.timestamp())
    if name.endswith("_per_month"):
        year, month = (now.year + 1, 1) if now.month == 12 else (now.year, now.month + 1)
        end = datetime(year, month, 1, tzinfo=UTC).timestamp()
        return now.strftime("%Y%m"), int(end - now.timestamp())
    raise ValueError(f"Not a counted limit: {name}")


@dataclass(frozen=True)
class Usage:
    """How much of a counted limit is used in the current window. `limit` and `remaining` are
    `None` when the plan has no limit."""

    limit: int | None
    used: int
    remaining: int | None
    resets_in_s: int


async def usage(
    redis: Redis, ent: Entitlements, name: str, identity: str, now: datetime | None = None
) -> Usage:
    """Reads the counter of `name` without counting a use."""
    limit = ent.limits[name]
    bucket, left = _window(name, now or datetime.now(UTC))
    if limit is None:
        return Usage(None, 0, None, left)
    try:
        raw = await redis.get(f"entitlement:{name}:{identity}:{bucket}")
    except RedisError as exc:
        raise AppError("provider_unavailable", 503, "Limit counter unavailable.") from exc
    used = int(raw) if raw else 0
    return Usage(limit, used, max(limit - used, 0), left)


async def consume(
    redis: Redis, ent: Entitlements, name: str, identity: str, now: datetime | None = None
) -> Usage:
    """Counts one use of `name`; raises `429 plan_limit_reached` past the plan's limit."""
    limit = ent.limits[name]
    moment = now or datetime.now(UTC)
    bucket, left = _window(name, moment)  # validates the name even when there is no limit
    if limit is None:
        return Usage(None, 0, None, left)
    key = f"entitlement:{name}:{identity}:{bucket}"
    try:
        count = await redis.incr(key)
        if count == 1:
            await redis.expire(key, left + 60)
    except RedisError as exc:
        raise AppError("provider_unavailable", 503, "Limit counter unavailable.") from exc
    if count > limit:
        raise AppError(
            "plan_limit_reached",
            429,
            "The limit of your plan is reached.",
            {"limit": name, "value": limit, "plan": ent.plan},
            headers={"Retry-After": str(max(left, 1))},
        )
    return Usage(limit, count, max(limit - count, 0), left)


def client_identity(request: Request, user_id: uuid.UUID | None) -> str:
    if user_id:
        return str(user_id)
    return request.client.host if request.client else "unknown"
