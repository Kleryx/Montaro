"""Devices and notification preferences endpoints."""

from collections.abc import Awaitable, Callable
from typing import Any

from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.core.security import CurrentUser
from montaro_api.modules.notifications.schema import DEVICES, NOTIFICATION_PREFS
from tests.factories import user_factory

Login = Callable[..., Awaitable[CurrentUser]]
TOKEN = "ExponentPushToken[abc123]"  # noqa: S105
BODY = {"expo_push_token": TOKEN, "platform": "ios", "locale": "ro"}
DEFAULTS = {
    "alerts_saved_trails": True,
    "trip_plan": True,
    "community_replies": True,
    "product_news": False,
    "channels": {"push": True, "email": True},
}


async def devices(db: Database) -> list[Document]:
    return [d async for d in db[DEVICES].find()]


async def test_register_is_idempotent(client: AsyncClient, db: Database, login_as: Login) -> None:
    user = await user_factory(db)
    await login_as(user)
    first = await client.post("/api/v1/me/devices", json=BODY)
    assert first.status_code == 204
    assert first.content == b""
    created = (await devices(db))[0]
    again = await client.post("/api/v1/me/devices", json={**BODY, "locale": "en"})
    assert again.status_code == 204
    rows = await devices(db)
    assert len(rows) == 1
    assert rows[0]["_id"] == created["_id"]
    assert rows[0]["locale"] == "en"
    assert rows[0]["user_id"] == user["_id"]
    assert rows[0]["created_at"] == created["created_at"]
    assert rows[0]["last_seen_at"] >= created["last_seen_at"]


async def test_token_moves_to_the_user_who_registers_it(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    first, second = await user_factory(db), await user_factory(db)
    await login_as(first)
    await client.post("/api/v1/me/devices", json=BODY)
    await login_as(second)
    await client.post("/api/v1/me/devices", json=BODY)
    rows = await devices(db)
    assert [r["user_id"] for r in rows] == [second["_id"]]


async def test_delete_is_idempotent_and_only_touches_own_devices(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    owner, other = await user_factory(db), await user_factory(db)
    await login_as(owner)
    await client.post("/api/v1/me/devices", json=BODY)

    await login_as(other)
    assert (await client.delete(f"/api/v1/me/devices/{TOKEN}")).status_code == 204
    assert len(await devices(db)) == 1  # not the other user's device

    await login_as(owner)
    assert (await client.delete(f"/api/v1/me/devices/{TOKEN}")).status_code == 204
    assert (await client.delete(f"/api/v1/me/devices/{TOKEN}")).status_code == 204
    assert await devices(db) == []


async def test_requires_login(client: AsyncClient, db: Database) -> None:
    assert (await client.post("/api/v1/me/devices", json=BODY)).status_code == 401
    assert (await client.delete(f"/api/v1/me/devices/{TOKEN}")).status_code == 401
    assert (await client.get("/api/v1/me/notification-preferences")).status_code == 401
    assert (await client.patch("/api/v1/me/notification-preferences", json={})).status_code == 401


async def test_register_validates_the_body(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await login_as(await user_factory(db))
    bad: list[dict[str, Any]] = [
        {**BODY, "platform": "windows"},
        {**BODY, "locale": "fr"},
        {**BODY, "expo_push_token": ""},
        {"platform": "ios", "locale": "ro"},
        {**BODY, "extra": 1},
    ]
    for body in bad:
        assert (await client.post("/api/v1/me/devices", json=body)).status_code == 422
    assert await devices(db) == []


async def test_preferences_default_to_the_documented_values(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await login_as(await user_factory(db))
    response = await client.get("/api/v1/me/notification-preferences")
    assert response.status_code == 200
    assert response.json() == DEFAULTS


async def test_patch_changes_only_the_given_fields(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    user = await user_factory(db)
    await login_as(user)
    patched = await client.patch(
        "/api/v1/me/notification-preferences",
        json={"trip_plan": False, "channels": {"email": False}},
    )
    expected = {**DEFAULTS, "trip_plan": False, "channels": {"push": True, "email": False}}
    assert patched.status_code == 200
    assert patched.json() == expected
    assert (await client.get("/api/v1/me/notification-preferences")).json() == expected

    again = await client.patch("/api/v1/me/notification-preferences", json={"product_news": True})
    assert again.json() == {**expected, "product_news": True}
    stored = await db[NOTIFICATION_PREFS].find_one({"_id": user["_id"]})
    assert stored is not None
    assert stored["prefs"]["product_news"] is True


async def test_patch_rejects_unknown_and_wrongly_typed_fields(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await login_as(await user_factory(db))
    for body in [{"sms": True}, {"trip_plan": "yes"}, {"channels": {"sms": True}}]:
        response = await client.patch("/api/v1/me/notification-preferences", json=body)
        assert response.status_code == 422
