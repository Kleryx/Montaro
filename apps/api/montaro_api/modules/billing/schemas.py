"""Request and response bodies of the billing API."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

PlanId = Literal["supporter_monthly", "supporter_yearly"]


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


class Entitlements(BaseModel):
    supporter: bool
    valid_until: datetime | None
    benefits: list[str]


class WebhookAck(BaseModel):
    received: bool = True
