"""The calls to Stripe (REST, form-encoded) and the webhook signature check.

Nothing here logs keys, signatures, e-mail addresses or payloads.
"""

import hashlib
import hmac
import time
from typing import Any

import httpx
import structlog

from montaro_api.core.errors import AppError
from montaro_api.modules.billing.settings import BillingSettings

log = structlog.get_logger()

HTTP_TIMEOUT_S = 10.0


def not_configured() -> AppError:
    return AppError("provider_not_configured", 503, "The payment provider is not configured.")


def unavailable() -> AppError:
    return AppError("provider_unavailable", 502, "The payment provider did not answer.")


def require_api(settings: BillingSettings) -> str:
    if not settings.stripe_secret_key:
        raise not_configured()
    return settings.stripe_secret_key


async def _call(
    settings: BillingSettings, method: str, path: str, data: dict[str, str] | None = None
) -> dict[str, Any]:
    key = require_api(settings)
    url = f"{settings.stripe_api_url.rstrip('/')}{path}"
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_S) as client:
            response = await client.request(
                method, url, data=data, headers={"Authorization": f"Bearer {key}"}
            )
    except httpx.HTTPError as exc:
        log.warning("stripe_unreachable", path=path, error=type(exc).__name__)
        raise unavailable() from exc
    if response.status_code >= 400:
        log.warning("stripe_error", path=path, status=response.status_code)
        raise unavailable()
    try:
        body = response.json()
    except ValueError as exc:
        raise unavailable() from exc
    if not isinstance(body, dict):
        raise unavailable()
    return body


async def create_checkout_session(
    settings: BillingSettings,
    *,
    price_id: str,
    user_id: str,
    plan_id: str,
    customer_id: str | None,
    trial_days: int = 0,
    success_url: str,
    cancel_url: str,
) -> str:
    data = {
        "mode": "subscription",
        "line_items[0][price]": price_id,
        "line_items[0][quantity]": "1",
        "client_reference_id": user_id,
        "success_url": success_url,
        "cancel_url": cancel_url,
        "metadata[user_id]": user_id,
        "metadata[plan_id]": plan_id,
        "subscription_data[metadata][user_id]": user_id,
        "subscription_data[metadata][plan_id]": plan_id,
    }
    if trial_days > 0:
        data["subscription_data[trial_period_days]"] = str(trial_days)
    if customer_id:
        data["customer"] = customer_id
    body = await _call(settings, "POST", "/v1/checkout/sessions", data)
    url = body.get("url")
    if not isinstance(url, str) or not url:
        raise unavailable()
    return url


async def create_portal_session(
    settings: BillingSettings, *, customer_id: str, return_url: str
) -> str:
    body = await _call(
        settings,
        "POST",
        "/v1/billing_portal/sessions",
        {"customer": customer_id, "return_url": return_url},
    )
    url = body.get("url")
    if not isinstance(url, str) or not url:
        raise unavailable()
    return url


async def cancel_subscription(settings: BillingSettings, subscription_id: str) -> None:
    """Cancels at once. A subscription Stripe no longer knows (404) counts as cancelled."""
    key = require_api(settings)
    url = f"{settings.stripe_api_url.rstrip('/')}/v1/subscriptions/{subscription_id}"
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_S) as client:
            response = await client.delete(url, headers={"Authorization": f"Bearer {key}"})
    except httpx.HTTPError as exc:
        log.warning("stripe_unreachable", path="/v1/subscriptions", error=type(exc).__name__)
        raise unavailable() from exc
    if response.status_code == 404:
        return
    if response.status_code >= 400:
        log.warning("stripe_error", path="/v1/subscriptions", status=response.status_code)
        raise unavailable()


def invalid_signature() -> AppError:
    return AppError("invalid_signature", 400, "The webhook signature is not valid.")


def verify_signature(settings: BillingSettings, payload: bytes, header: str | None) -> None:
    """Stripe signs `<timestamp>.<payload>` with HMAC-SHA256; the header is `t=...,v1=...`."""
    secret = settings.stripe_webhook_secret
    if not secret:
        raise not_configured()
    if not header:
        raise invalid_signature()
    timestamp: str | None = None
    signatures: list[str] = []
    for part in header.split(","):
        name, _, value = part.strip().partition("=")
        if name == "t":
            timestamp = value
        elif name == "v1":
            signatures.append(value)
    if timestamp is None or not signatures:
        raise invalid_signature()
    try:
        signed_at = int(timestamp)
    except ValueError as exc:
        raise invalid_signature() from exc
    if abs(time.time() - signed_at) > settings.webhook_tolerance_s:
        raise invalid_signature()
    expected = hmac.new(
        secret.encode(), f"{timestamp}.".encode() + payload, hashlib.sha256
    ).hexdigest()
    if not any(hmac.compare_digest(expected, s) for s in signatures):
        raise invalid_signature()
