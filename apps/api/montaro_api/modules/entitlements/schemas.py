"""Response bodies of the entitlements API."""

from datetime import datetime

from pydantic import BaseModel


class Entitlements(BaseModel):
    plan: str
    features: list[str]
    # `null` is "no limit".
    limits: dict[str, int | None]
    # End of the paid period; `null` for the free plan.
    valid_until: datetime | None


class FeatureAccess(BaseModel):
    feature: str
    plan: str
    allowed: bool = True
