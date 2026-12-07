"""Supporter subscription: plans, Stripe checkout and portal, entitlements and the webhook."""

import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.billing import service, stripe_client
from montaro_api.modules.billing.schemas import (
    CheckoutOut,
    CheckoutRequest,
    Entitlements,
    PlanList,
    PortalOut,
    WebhookAck,
)
from montaro_api.modules.billing.settings import BillingSettings, get_billing_settings

router = APIRouter(tags=["billing"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Settings = Annotated[BillingSettings, Depends(get_billing_settings)]


@router.get("/billing/plans", response_model=PlanList)
async def plans() -> PlanList:
    return PlanList(items=service.PLANS)


@router.post("/billing/checkout", response_model=CheckoutOut)
async def checkout(body: CheckoutRequest, db: Db, user: User, settings: Settings) -> CheckoutOut:
    url = await service.checkout(db, settings, user.id, body.plan_id)
    return CheckoutOut(checkout_url=url)


@router.post("/billing/portal", response_model=PortalOut)
async def portal(db: Db, user: User, settings: Settings) -> PortalOut:
    return PortalOut(portal_url=await service.portal(db, settings, user.id))


@router.get("/me/entitlements", response_model=Entitlements)
async def entitlements(db: Db, user: User) -> Entitlements:
    return await service.entitlements(db, user.id)


@router.post("/billing/webhook", response_model=WebhookAck)
async def webhook(request: Request, db: Db, settings: Settings) -> WebhookAck:
    payload = await request.body()
    stripe_client.verify_signature(settings, payload, request.headers.get("Stripe-Signature"))
    try:
        event: Any = json.loads(payload)
    except ValueError as exc:
        raise AppError("invalid_payload", 400, "The webhook body is not valid JSON.") from exc
    if not isinstance(event, dict):
        raise AppError("invalid_payload", 400, "The webhook body is not valid JSON.")
    await service.handle_event(db, settings, event)
    return WebhookAck()
