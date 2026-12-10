"""The one place that says what each plan includes (ADR 0004).

To move a feature between plans, change one line of `FEATURE_MIN_PLAN`. To add a plan, add its id
to `PLAN_ORDER` (cheapest first) and a column to `LIMITS`; a plan includes every feature whose
minimum plan is at or below it. Nothing else in the codebase names a plan: other modules ask for
a feature (`require_feature("...")`) or a limit (`limit_of(...)`), never for "plus".

Safety and navigation are never listed here and never gated: the modules named in
`test_never_gated.py` do not import this package.
"""

from typing import Final

FREE: Final = "free"
PLUS: Final = "plus"
# Cheapest first; a plan includes everything the plans before it include.
PLAN_ORDER: Final = (FREE, PLUS)

# Feature -> the cheapest plan that includes it.
FEATURE_MIN_PLAN: Final[dict[str, str]] = {
    "ai_trail_assistant": PLUS,
    "ai_trip_planner": PLUS,
    "gear_full": PLUS,  # #708
    "layers_advanced": PLUS,  # #712, #713, #714
    "weather_animated": PLUS,
    "offline_regions": PLUS,  # whole-area offline maps on mobile
    "stats_advanced": PLUS,
    "device_sync": PLUS,
}

# Limit -> plan -> value. `None` means "no limit". The numbers are for the owner to set (ADR 0004:
# AI requests per day, the fair-use ceiling, collections and exports of the free plan). Until
# the owner decides they stay `None`, so this mechanism throttles nothing; do not invent values.
# The suffix says how the limit is counted: `_per_day` and `_per_month` are counters that reset
# at the start of the UTC day or month, `_max` is a cap on how many the user may own.
OWNER_TBD: Final = None
LIMITS: Final[dict[str, dict[str, int | None]]] = {
    # AI search of a signed-in user, counted per user.
    "ai_search_per_day": {FREE: OWNER_TBD, PLUS: OWNER_TBD},
    # AI search without an account, counted per IP address (the landing demo, ADR 0004).
    "ai_search_anon_per_day": {FREE: OWNER_TBD, PLUS: OWNER_TBD},
    # The trail assistant, counted per user.
    "ai_assistant_per_day": {FREE: OWNER_TBD, PLUS: OWNER_TBD},
    "collections_max": {FREE: OWNER_TBD, PLUS: OWNER_TBD},
    "exports_max": {FREE: OWNER_TBD, PLUS: OWNER_TBD},
    # Photos a user may upload per (Romanian) day and keep in total (#752). The numbers are for
    # the owner to set; Plus gets more than Free. Until then only `MONTARO_PHOTOS_DAILY_LIMIT`
    # applies.
    "photo_uploads_per_day": {FREE: OWNER_TBD, PLUS: OWNER_TBD},
    "photo_uploads_max": {FREE: OWNER_TBD, PLUS: OWNER_TBD},
}

# Plan -> the badge shown next to the name and the ring around the avatar (#744). A plan with no
# entry (the free plan) has no badge. `color` is a hex colour; the label is a plan name, the same
# in every language.
PLAN_BADGES: Final[dict[str, dict[str, str]]] = {
    PLUS: {"label": "Plus", "color": "#94F477"},
}

# Billing plan id (see `billing.schemas.PlanId`) -> plan. The `supporter_*` ids are the old names.
BILLING_PLAN_TO_PLAN: Final[dict[str, str]] = {
    "plus_monthly": PLUS,
    "plus_yearly": PLUS,
    "supporter_monthly": PLUS,
    "supporter_yearly": PLUS,
}
# Any other active subscription (unknown or missing plan id) counts as this plan.
DEFAULT_PAID_PLAN: Final = PLUS


def rank(plan: str) -> int:
    return PLAN_ORDER.index(plan)


def features_of(plan: str) -> list[str]:
    """Features the plan includes, sorted."""
    return sorted(f for f, minimum in FEATURE_MIN_PLAN.items() if rank(minimum) <= rank(plan))


def limits_of(plan: str) -> dict[str, int | None]:
    return {name: per_plan.get(plan) for name, per_plan in LIMITS.items()}


def required_plan(feature: str) -> str:
    return FEATURE_MIN_PLAN[feature]


def badge_of(plan: str) -> dict[str, str] | None:
    """Plan, label and colour of the plan's badge, or `None` when the plan has none."""
    badge = PLAN_BADGES.get(plan)
    return {"plan": plan, **badge} if badge else None
