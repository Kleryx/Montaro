"""Response bodies of the entitlements API."""

from datetime import datetime

from pydantic import BaseModel


class PlanBadge(BaseModel):
    """What the badge of a plan looks like; the label means the same as the colour."""

    plan: str
    label: str
    color: str


class Entitlements(BaseModel):
    plan: str
    features: list[str]
    # `null` is "no limit".
    limits: dict[str, int | None]
    # End of the paid period; `null` for the free plan.
    valid_until: datetime | None
    # The badge of the plan; `null` for plans without one.
    badge: PlanBadge | None = None
    # Where the plan was bought: `stripe` (web), `app_store`, `play_store`; `null` when free.
    # The apps use it to send the user to the right place to manage or cancel it.
    source: str | None = None


class FeatureAccess(BaseModel):
    feature: str
    plan: str
    allowed: bool = True
