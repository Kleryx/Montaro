"""Supporter subscription: plans, checkout, portal, entitlements, webhook, export, deletion.

Stripe is always mocked (respx); the webhook signatures are built here with a test-only secret.
"""

import hashlib
import hmac
import json
import time
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
import respx
from factories import user_factory
from httpx import AsyncClient, Response
from montaro_api.core.db import Database
from montaro_api.modules.billing import delete as billing_delete
from montaro_api.modules.billing import export as billing_export
from montaro_api.modules.billing.schema import SUBSCRIPTIONS
from montaro_api.modules.billing.settings import get_billing_settings

pytestmark = pytest.mark.usefixtures("db")

STRIPE = "https://api.stripe.com"
WEBHOOK_SECRET = "whsec_test_only"  # noqa: S105
PLANS = "/api/v1/billing/plans"
CHECKOUT = "/api/v1/billing/checkout"
PORTAL = "/api/v1/billing/portal"
WEBHOOK = "/api/v1/billing/webhook"
ENTITLEMENTS = "/api/v1/me/entitlements"


@pytest.fixture
def configured(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("MONTARO_BILLING_STRIPE_SECRET_KEY", "sk_test_only")
    monkeypatch.setenv("MONTARO_BILLING_STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setenv("MONTARO_BILLING_PRICE_MONTHLY_ID", "price_month")
    monkeypatch.setenv("MONTARO_BILLING_PRICE_YEARLY_ID", "price_year")
    get_billing_settings.cache_clear()
    yield
    get_billing_settings.cache_clear()


@pytest.fixture
def unconfigured(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for name in (
        "STRIPE_SECRET_KEY",
        "STRIPE_WEBHOOK_SECRET",
        "PRICE_MONTHLY_ID",
        "PRICE_YEARLY_ID",
    ):
        monkeypatch.delenv(f"MONTARO_BILLING_{name}", raising=False)
    get_billing_settings.cache_clear()
    yield
    get_billing_settings.cache_clear()


def sign(payload: bytes, *, secret: str = WEBHOOK_SECRET, at: int | None = None) -> str:
    stamp = int(time.time()) if at is None else at
    digest = hmac.new(secret.encode(), f"{stamp}.".encode() + payload, hashlib.sha256).hexdigest()
    return f"t={stamp},v1={digest}"


async def send(client: AsyncClient, event: dict[str, Any], **kwargs: Any) -> Response:
    payload = json.dumps(event).encode()
    header = kwargs.pop("header", None) or sign(payload, **kwargs)
    return await client.post(WEBHOOK, content=payload, headers={"Stripe-Signature": header})


def ts(delta: timedelta = timedelta()) -> int:
    return int((datetime.now(UTC) + delta).timestamp())


def completed(user_id: Any, *, created: int | None = None, paid: bool = True) -> dict[str, Any]:
    return {
        "type": "checkout.session.completed",
        "created": created or ts(),
        "data": {
            "object": {
                "mode": "subscription",
                "client_reference_id": str(user_id),
                "customer": "cus_1",
                "subscription": "sub_1",
                "payment_status": "paid" if paid else "unpaid",
                "metadata": {"user_id": str(user_id), "plan_id": "supporter_monthly"},
            }
        },
    }


def sub_event(kind: str, *, status: str, created: int, end: int | None = None) -> dict[str, Any]:
    return {
        "type": kind,
        "created": created,
        "data": {
            "object": {
                "id": "sub_1",
                "customer": "cus_1",
                "status": status,
                "current_period_end": end or ts(timedelta(days=30)),
                "metadata": {},
                "items": {"data": [{"price": {"id": "price_year"}}]},
            }
        },
    }


async def subscribe(db: Database, client: AsyncClient, user: dict[str, Any]) -> None:
    assert (await send(client, completed(user["_id"]))).status_code == 200
    assert (
        await send(
            client, sub_event("customer.subscription.updated", status="active", created=ts())
        )
    ).status_code == 200


async def test_plans_are_static_and_public(client: AsyncClient, unconfigured: None) -> None:
    body = (await client.get(PLANS)).json()
    assert [(p["id"], p["price_ron"], p["interval"]) for p in body["items"]] == [
        ("supporter_monthly", 19, "month"),
        ("supporter_yearly", 149, "year"),
    ]
    assert all(p["benefits"] == ["supporter_badge", "beta_access"] for p in body["items"])


async def test_requires_login(client: AsyncClient, configured: None) -> None:
    assert (await client.post(CHECKOUT, json={"plan_id": "supporter_monthly"})).status_code == 401
    assert (await client.post(PORTAL)).status_code == 401
    assert (await client.get(ENTITLEMENTS)).status_code == 401


async def test_not_configured_is_503(
    client: AsyncClient, db: Database, login_as: Any, unconfigured: None
) -> None:
    await login_as(await user_factory(db))
    response = await client.post(CHECKOUT, json={"plan_id": "supporter_monthly"})
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "provider_not_configured"
    assert (await client.post(WEBHOOK, content=b"{}")).status_code == 503


async def test_checkout_returns_stripe_url(
    client: AsyncClient, db: Database, login_as: Any, configured: None
) -> None:
    user = await user_factory(db)
    await login_as(user)
    with respx.mock(assert_all_called=True) as stripe:
        route = stripe.post(f"{STRIPE}/v1/checkout/sessions").mock(
            return_value=Response(200, json={"url": "https://checkout.stripe.test/s/1"})
        )
        response = await client.post(CHECKOUT, json={"plan_id": "supporter_yearly"})
    assert response.status_code == 200
    assert response.json() == {"checkout_url": "https://checkout.stripe.test/s/1"}
    sent = route.calls.last.request.content.decode()
    assert "price_year" in sent
    assert str(user["_id"]) in sent


async def test_checkout_provider_down_is_502(
    client: AsyncClient, db: Database, login_as: Any, configured: None
) -> None:
    await login_as(await user_factory(db))
    with respx.mock() as stripe:
        stripe.post(f"{STRIPE}/v1/checkout/sessions").mock(return_value=Response(500))
        response = await client.post(CHECKOUT, json={"plan_id": "supporter_monthly"})
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "provider_unavailable"


async def test_invalid_plan_is_rejected(
    client: AsyncClient, db: Database, login_as: Any, configured: None
) -> None:
    await login_as(await user_factory(db))
    assert (await client.post(CHECKOUT, json={"plan_id": "gold"})).status_code == 422


async def test_webhook_rejects_bad_signature(client: AsyncClient, configured: None) -> None:
    payload = json.dumps(completed(uuid.uuid4())).encode()
    for header in (
        None,
        "garbage",
        sign(payload, secret="wrong"),  # noqa: S106
        sign(payload, at=ts(-timedelta(hours=1))),
    ):
        headers = {"Stripe-Signature": header} if header else {}
        response = await client.post(WEBHOOK, content=payload, headers=headers)
        assert response.status_code == 400
        assert response.json()["error"]["code"] == "invalid_signature"


async def test_events_drive_the_subscription(
    client: AsyncClient, db: Database, login_as: Any, configured: None
) -> None:
    user = await user_factory(db)
    await login_as(user)
    assert (await client.get(ENTITLEMENTS)).json() == {
        "supporter": False,
        "valid_until": None,
        "benefits": [],
    }

    await subscribe(db, client, user)
    body = (await client.get(ENTITLEMENTS)).json()
    assert body["supporter"] is True
    assert body["benefits"] == ["supporter_badge", "beta_access"]
    assert body["valid_until"] is not None
    row = await db[SUBSCRIPTIONS].find_one({"user_id": user["_id"]})
    assert row is not None
    assert row["stripe_subscription_id"] == "sub_1"
    assert row["plan_id"] == "supporter_yearly"  # from the price id on the updated event

    failed = {
        "type": "invoice.payment_failed",
        "created": ts(timedelta(minutes=1)),
        "data": {"object": {"subscription": "sub_1", "customer": "cus_1"}},
    }
    assert (await send(client, failed)).status_code == 200
    assert (await client.get(ENTITLEMENTS)).json()["supporter"] is False

    back = sub_event(
        "customer.subscription.updated", status="active", created=ts(timedelta(minutes=2))
    )
    await send(client, back)
    assert (await client.get(ENTITLEMENTS)).json()["supporter"] is True

    gone = sub_event(
        "customer.subscription.deleted", status="canceled", created=ts(timedelta(minutes=3))
    )
    await send(client, gone)
    assert (await client.get(ENTITLEMENTS)).json()["supporter"] is False
    row = await db[SUBSCRIPTIONS].find_one({"user_id": user["_id"]})
    assert row is not None
    assert row["status"] == "canceled"


async def test_unpaid_checkout_is_not_supporter(
    client: AsyncClient, db: Database, login_as: Any, configured: None
) -> None:
    user = await user_factory(db)
    await login_as(user)
    await send(client, completed(user["_id"], paid=False))
    assert (await client.get(ENTITLEMENTS)).json()["supporter"] is False


async def test_expired_period_is_not_supporter(
    client: AsyncClient, db: Database, login_as: Any, configured: None
) -> None:
    user = await user_factory(db)
    await login_as(user)
    await send(client, completed(user["_id"]))
    await send(
        client,
        sub_event(
            "customer.subscription.updated",
            status="active",
            created=ts(),
            end=ts(-timedelta(days=1)),
        ),
    )
    assert (await client.get(ENTITLEMENTS)).json()["supporter"] is False


async def test_stale_event_is_ignored(
    client: AsyncClient, db: Database, login_as: Any, configured: None
) -> None:
    user = await user_factory(db)
    await login_as(user)
    await send(client, completed(user["_id"], created=ts(-timedelta(minutes=5))))
    await send(client, sub_event("customer.subscription.deleted", status="canceled", created=ts()))
    # An older "updated: active" arriving late must not bring the subscription back.
    await send(
        client,
        sub_event(
            "customer.subscription.updated", status="active", created=ts(-timedelta(minutes=1))
        ),
    )
    assert (await client.get(ENTITLEMENTS)).json()["supporter"] is False


async def test_unknown_event_and_unknown_user_are_acknowledged(
    client: AsyncClient, db: Database, configured: None
) -> None:
    assert (
        await send(client, {"type": "charge.refunded", "created": ts(), "data": {"object": {}}})
    ).status_code == 200
    assert (await send(client, completed(uuid.uuid4()))).status_code == 200
    assert await db[SUBSCRIPTIONS].count_documents({}) == 0


async def test_already_subscribed_is_409(
    client: AsyncClient, db: Database, login_as: Any, configured: None
) -> None:
    user = await user_factory(db)
    await login_as(user)
    await subscribe(db, client, user)
    response = await client.post(CHECKOUT, json={"plan_id": "supporter_monthly"})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "already_subscribed"


async def test_portal(client: AsyncClient, db: Database, login_as: Any, configured: None) -> None:
    user = await user_factory(db)
    await login_as(user)
    assert (await client.post(PORTAL)).status_code == 404
    await subscribe(db, client, user)
    with respx.mock() as stripe:
        route = stripe.post(f"{STRIPE}/v1/billing_portal/sessions").mock(
            return_value=Response(200, json={"url": "https://portal.stripe.test/p/1"})
        )
        response = await client.post(PORTAL)
    assert response.json() == {"portal_url": "https://portal.stripe.test/p/1"}
    assert "cus_1" in route.calls.last.request.content.decode()


async def test_export_has_the_subscription(
    client: AsyncClient, db: Database, login_as: Any, configured: None
) -> None:
    user = await user_factory(db)
    await login_as(user)
    assert await billing_export.export_user_data(db, user["_id"]) == {"subscription": None}
    await subscribe(db, client, user)
    data = (await billing_export.export_user_data(db, user["_id"]))["subscription"]
    assert data["status"] == "active"
    assert data["stripe_subscription_id"] == "sub_1"


async def test_account_deletion_cancels_the_subscription(
    client: AsyncClient, db: Database, login_as: Any, configured: None
) -> None:
    user = await user_factory(db)
    await login_as(user)
    await subscribe(db, client, user)
    with respx.mock(assert_all_called=True) as stripe:
        stripe.delete(f"{STRIPE}/v1/subscriptions/sub_1").mock(
            return_value=Response(200, json={"status": "canceled"})
        )
        await billing_delete.delete_user_data(db, user["_id"])
    assert await db[SUBSCRIPTIONS].count_documents({"user_id": user["_id"]}) == 0


async def test_deletion_is_kept_if_stripe_is_down(
    client: AsyncClient, db: Database, login_as: Any, configured: None
) -> None:
    from montaro_api.core.errors import AppError

    user = await user_factory(db)
    await login_as(user)
    await subscribe(db, client, user)
    with respx.mock() as stripe:
        stripe.delete(f"{STRIPE}/v1/subscriptions/sub_1").mock(return_value=Response(500))
        with pytest.raises(AppError):
            await billing_delete.delete_user_data(db, user["_id"])
    assert await db[SUBSCRIPTIONS].count_documents({"user_id": user["_id"]}) == 1
