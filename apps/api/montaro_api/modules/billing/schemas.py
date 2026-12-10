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


class PlanList(BaseModel):
    items: list[Plan]


class CheckoutRequest(BaseModel):
    plan_id: PlanId


class CheckoutOut(BaseModel):
    checkout_url: str


class PortalOut(BaseModel):
    portal_url: str


class WebhookAck(BaseModel):
    received: bool = True
