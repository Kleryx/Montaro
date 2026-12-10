"""Request and response bodies of the billing API."""

from typing import Literal

from pydantic import BaseModel

PlanId = Literal["plus_monthly", "plus_yearly"]
# Ids used before "Supporter" became Montaro Plus (ADR 0004); same prices.
LEGACY_PLAN_IDS: dict[str, PlanId] = {
    "supporter_monthly": "plus_monthly",
    "supporter_yearly": "plus_yearly",
}


class Plan(BaseModel):
    id: PlanId
    price_ron: int
    interval: Literal["month", "year"]
    benefits: list[str]


class PlanColumn(BaseModel):
    """What one plan of the catalogue includes, read from `entitlements/plans.py`."""

    id: str
    features: list[str]
    # `null` is "no limit" or "not decided yet" (the owner has not set the number).
    limits: dict[str, int | None]


class PlanList(BaseModel):
    items: list[Plan]
    # Free and paid plans, cheapest first, so the pricing page is never written by hand.
    catalog: list[PlanColumn] = []
    trial_days: int = 0


class CheckoutRequest(BaseModel):
    plan_id: PlanId


class CheckoutOut(BaseModel):
    checkout_url: str


class PortalOut(BaseModel):
    portal_url: str


class WebhookAck(BaseModel):
    received: bool = True
