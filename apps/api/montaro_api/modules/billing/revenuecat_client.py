"""Reads a subscriber from RevenueCat (App Store and Google Play) and checks its webhook.

RevenueCat is the source of truth for store purchases: the webhook only says *who* changed, and
the subscriber is then read again, so late or repeated events cannot leave a wrong state.
Nothing here logs keys, user ids or payloads.
"""

import hmac
from typing import Any
from urllib.parse import quote

import httpx
import structlog

from montaro_api.core.errors import AppError
from montaro_api.modules.billing.settings import BillingSettings
from montaro_api.modules.billing.stripe_client import not_configured, unavailable

log = structlog.get_logger()

HTTP_TIMEOUT_S = 10.0


def require_api(settings: BillingSettings) -> str:
    if not settings.revenuecat_secret_key:
        raise not_configured()
    return settings.revenuecat_secret_key


def verify_webhook(settings: BillingSettings, authorization: str | None) -> None:
    expected = settings.revenuecat_webhook_auth
    if not expected or not settings.revenuecat_secret_key:
        raise not_configured()
    if not authorization or not hmac.compare_digest(authorization.encode(), expected.encode()):
        raise AppError("invalid_signature", 401, "The webhook authorization is not valid.")


async def get_subscriber(settings: BillingSettings, app_user_id: str) -> dict[str, Any]:
    key = require_api(settings)
    url = f"{settings.revenuecat_api_url.rstrip('/')}/v1/subscribers/{quote(app_user_id, safe='')}"
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_S) as client:
            response = await client.get(url, headers={"Authorization": f"Bearer {key}"})
    except httpx.HTTPError as exc:
        log.warning("revenuecat_unreachable", error=type(exc).__name__)
        raise unavailable() from exc
    if response.status_code >= 400:
        log.warning("revenuecat_error", status=response.status_code)
        raise unavailable()
    try:
        body = response.json()
    except ValueError as exc:
        raise unavailable() from exc
    subscriber = body.get("subscriber") if isinstance(body, dict) else None
    if not isinstance(subscriber, dict):
        raise unavailable()
    return subscriber
