"""Montaro Plus subscription: plans, Stripe checkout and portal, the Stripe webhook, and the
App Store / Google Play purchases through RevenueCat (sync and webhook).

`GET /me/entitlements` moved to `modules/entitlements`.
"""

import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.billing import revenuecat_client, service, store, stripe_client
from montaro_api.modules.billing.schemas import (
    CheckoutOut,
    CheckoutRequest,
    PlanList,
    PortalOut,
    StoreSubscriptionOut,
    WebhookAck,
)
from montaro_api.modules.billing.settings import BillingSettings, get_billing_settings

router = APIRouter(tags=["billing"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Settings = Annotated[BillingSettings, Depends(get_billing_settings)]


@router.get("/billing/plans", response_model=PlanList)
async def plans() -> PlanList:
    return PlanList(
        items=service.PLANS, catalog=service.CATALOG, trial_days=service.TRIAL_DAYS
    )


@router.post("/billing/checkout", response_model=CheckoutOut)
async def checkout(body: CheckoutRequest, db: Db, user: User, settings: Settings) -> CheckoutOut:
    url = await service.checkout(db, settings, user.id, body.plan_id)
    return CheckoutOut(checkout_url=url)


@router.post("/billing/portal", response_model=PortalOut)
async def portal(db: Db, user: User, settings: Settings) -> PortalOut:
    return PortalOut(portal_url=await service.portal(db, settings, user.id))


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


def _store_out(doc: dict[str, Any] | None) -> StoreSubscriptionOut:
    bought = (doc or {}).get("store_subscription")
    if not isinstance(bought, dict):
        return StoreSubscriptionOut(active=False)
    return StoreSubscriptionOut(
        active=store.store_active(doc),
        store=bought.get("store"),
        plan_id=bought.get("plan_id"),
        status=bought.get("status"),
        expires_at=bought.get("expires_at"),
        will_renew=bought.get("will_renew"),
        billing_issue=bool(bought.get("billing_issue")),
    )


@router.post("/billing/store/sync", response_model=StoreSubscriptionOut)
async def store_sync(db: Db, user: User, settings: Settings) -> StoreSubscriptionOut:
    """Called by the mobile app after a purchase or "Restore purchases": reads RevenueCat now,
    without waiting for its webhook."""
    return _store_out(await store.sync_user(db, settings, user.id))


@router.post("/billing/revenuecat/webhook", response_model=WebhookAck)
async def revenuecat_webhook(request: Request, db: Db, settings: Settings) -> WebhookAck:
    revenuecat_client.verify_webhook(settings, request.headers.get("Authorization"))
    try:
        body: Any = json.loads(await request.body())
    except ValueError as exc:
        raise AppError("invalid_payload", 400, "The webhook body is not valid JSON.") from exc
    if not isinstance(body, dict):
        raise AppError("invalid_payload", 400, "The webhook body is not valid JSON.")
    await store.handle_webhook(db, settings, body)
    return WebhookAck()
