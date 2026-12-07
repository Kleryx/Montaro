"""`notify`: preferences, language, rate limit, Expo tickets and receipts (Expo is mocked)."""

import uuid
from datetime import timedelta
from typing import Any

import httpx
import pytest
import respx
from montaro_api.core import mail
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.mail import OutgoingEmail
from montaro_api.modules.notifications import service
from montaro_api.modules.notifications.schema import DEVICES, NOTIFICATION_LOG, NOTIFICATION_PREFS
from montaro_api.modules.notifications.settings import get_notification_settings
from tests.factories import user_factory

PUSH = "https://exp.host/--/api/v2/push/send"
RECEIPTS = "https://exp.host/--/api/v2/push/getReceipts"
TITLE = {"ro": "Alertă pe traseu", "en": "Trail alert"}
BODY = {"ro": "Traseul Omu e închis.", "en": "The Omu trail is closed."}
URL = "/trails/omu"


@pytest.fixture(autouse=True)
def fresh_settings() -> Any:
    get_notification_settings.cache_clear()
    yield
    get_notification_settings.cache_clear()


async def add_device(db: Database, user: Document, token: str, locale: str = "ro") -> None:
    stamp = m.now()
    await db[DEVICES].insert_one(
        {
            "_id": uuid.uuid4(),
            "user_id": user["_id"],
            "expo_push_token": token,
            "platform": "android",
            "locale": locale,
            "created_at": stamp,
            "last_seen_at": stamp,
        }
    )


async def set_prefs(db: Database, user: Document, **prefs: Any) -> None:
    current = (await service.get_preferences(db, user["_id"])).model_dump()
    channels = {**current["channels"], **prefs.pop("channels", {})}
    await db[NOTIFICATION_PREFS].update_one(
        {"_id": user["_id"]},
        {"$set": {"prefs": {**current, **prefs, "channels": channels}}},
        upsert=True,
    )


def tickets(*statuses: str | dict[str, Any]) -> httpx.Response:
    data = [
        {"status": "ok", "id": f"ticket-{i}"} if s == "ok" else s for i, s in enumerate(statuses)
    ]
    return httpx.Response(200, json={"data": data})


async def log(db: Database) -> list[Document]:
    return [r async for r in db[NOTIFICATION_LOG].find().sort("sent_at", 1)]


async def send(db: Database, user: Document, kind: str = "alert_saved_trail", **kw: Any) -> Any:
    return await service.notify(db, user["_id"], kind, title=TITLE, body=BODY, url=URL, **kw)


@respx.mock
async def test_sends_push_and_email_in_the_language_of_each(
    db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await user_factory(db, locale="en", email="ana@exemplu.ro")
    await add_device(db, user, "ExponentPushToken[ro]", "ro")
    await add_device(db, user, "ExponentPushToken[en]", "en")
    route = respx.post(PUSH).mock(return_value=tickets("ok", "ok"))

    result = await send(db, user)

    assert result.ok
    assert result.sent == ["push", "email"]
    messages = {x["to"]: x for x in route.calls.last.request.read() and _json(route)}
    assert messages["ExponentPushToken[ro]"]["title"] == "Alertă pe traseu"
    assert messages["ExponentPushToken[en]"]["title"] == "Trail alert"
    assert messages["ExponentPushToken[en]"]["body"] == "The Omu trail is closed."
    assert messages["ExponentPushToken[ro]"]["data"]["url"] == "http://localhost:3000/trails/omu"
    assert len(outbox) == 1
    mail_out = outbox[0]
    assert mail_out.to == "ana@exemplu.ro"
    assert mail_out.subject == "Trail alert"
    assert "The Omu trail is closed." in mail_out.text
    assert "http://localhost:3000/trails/omu" in mail_out.html
    assert "Open in Montaro" in mail_out.html
    rows = await log(db)
    assert sorted((r["channel"], r["status"]) for r in rows) == [
        ("email", "sent"), ("push", "sent"), ("push", "sent"),
    ]  # fmt: skip
    assert {r["notification_id"] for r in rows} == {result.notification_id}
    assert {r["ticket_id"] for r in rows if r["channel"] == "push"} == {"ticket-0", "ticket-1"}


def _json(route: Any) -> list[dict[str, Any]]:
    import json

    payload: list[dict[str, Any]] = json.loads(route.calls.last.request.content)
    return payload


@respx.mock
async def test_email_uses_romanian_for_a_romanian_user(
    db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await user_factory(db, locale="ro")
    await set_prefs(db, user, channels={"push": False})
    result = await send(db, user)
    assert result.sent == ["email"]
    assert outbox[0].subject == "Alertă pe traseu"
    assert "Deschide în Montaro" in outbox[0].text


@respx.mock
async def test_absolute_urls_are_kept(db: Database, outbox: list[OutgoingEmail]) -> None:
    user = await user_factory(db)
    await service.notify(
        db, user["_id"], "trail_retired", title=TITLE, body=BODY, url="https://montaro.ro/x"
    )
    assert "https://montaro.ro/x" in outbox[0].html


@respx.mock
async def test_channel_preferences_are_respected(db: Database, outbox: list[OutgoingEmail]) -> None:
    user = await user_factory(db)
    await add_device(db, user, "ExponentPushToken[a]")
    route = respx.post(PUSH).mock(return_value=tickets("ok"))

    await set_prefs(db, user, channels={"push": False})
    assert (await send(db, user)).sent == ["email"]
    assert route.call_count == 0

    await set_prefs(db, user, channels={"push": True, "email": False})
    assert (await send(db, user)).sent == ["push"]
    assert route.call_count == 1
    assert len(outbox) == 1  # only the first call sent an e-mail

    await set_prefs(db, user, channels={"push": False, "email": False})
    nothing = await send(db, user)
    assert nothing.skipped == "no_channel"
    assert nothing.sent == []
    assert not nothing.ok


@respx.mock
async def test_push_without_devices_sends_no_request(
    db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await user_factory(db)
    route = respx.post(PUSH).mock(return_value=tickets())
    assert (await send(db, user)).sent == ["email"]
    assert route.call_count == 0


@pytest.mark.parametrize(
    ("kind", "preference"),
    [
        ("alert_saved_trail", "alerts_saved_trails"),
        ("trail_retired", "alerts_saved_trails"),
        ("trip_plan_reminder", "trip_plan"),
        ("trip_plan_overdue", "trip_plan"),
        ("community_reply", "community_replies"),
        ("community_mention", "community_replies"),
    ],
)
async def test_kind_maps_to_its_preference(
    db: Database, outbox: list[OutgoingEmail], kind: str, preference: str
) -> None:
    assert service.preference_for(kind) == preference
    user = await user_factory(db)
    await set_prefs(db, user, **{preference: False})
    result = await send(db, user, kind)
    assert result.skipped == "preference"
    assert outbox == []
    assert await log(db) == []
    await set_prefs(db, user, **{preference: True})
    assert (await send(db, user, kind)).sent == ["email"]


def test_unknown_kinds_are_rejected() -> None:
    for kind in ("product_news", "marketing", "trip_plan", ""):
        with pytest.raises(ValueError, match="Unknown notification kind"):
            service.preference_for(kind)


async def test_unknown_or_deleted_user_gets_nothing(
    db: Database, outbox: list[OutgoingEmail]
) -> None:
    ghost = await service.notify(db, uuid.uuid4(), "trail_retired", title=TITLE, body=BODY, url=URL)
    assert ghost.skipped == "unknown_user"
    gone = await user_factory(db, deleted_at=m.now())
    assert (await send(db, gone)).skipped == "unknown_user"
    assert outbox == []


@respx.mock
async def test_expo_requests_are_batched_by_100(db: Database) -> None:
    user = await user_factory(db)
    await set_prefs(db, user, channels={"email": False})
    for i in range(150):
        await add_device(db, user, f"ExponentPushToken[{i:03d}]")
    route = respx.post(PUSH).mock(
        side_effect=lambda request: tickets(*["ok"] * len(_body(request)))
    )
    result = await send(db, user)
    assert [len(_body(call.request)) for call in route.calls] == [100, 50]
    assert result.ok
    assert len([r for r in await log(db) if r["status"] == "sent"]) == 150


def _body(request: httpx.Request) -> list[Any]:
    import json

    data: list[Any] = json.loads(request.content)
    return data


@respx.mock
async def test_access_token_is_sent_only_when_configured(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    user = await user_factory(db)
    await set_prefs(db, user, channels={"email": False})
    await add_device(db, user, "ExponentPushToken[a]")
    route = respx.post(PUSH).mock(return_value=tickets("ok"))
    await send(db, user)
    assert "Authorization" not in route.calls.last.request.headers

    monkeypatch.setenv("MONTARO_NOTIFICATIONS_EXPO_ACCESS_TOKEN", "expo-secret")
    get_notification_settings.cache_clear()
    await send(db, user)
    assert route.calls.last.request.headers["Authorization"] == "Bearer expo-secret"


@respx.mock
async def test_device_not_registered_ticket_deletes_the_token(db: Database) -> None:
    user = await user_factory(db)
    await set_prefs(db, user, channels={"email": False})
    await add_device(db, user, "ExponentPushToken[good]")
    await add_device(db, user, "ExponentPushToken[dead]")
    respx.post(PUSH).mock(
        side_effect=lambda request: tickets(
            *[
                "ok"
                if "good" in x["to"]
                else {
                    "status": "error",
                    "message": "x",
                    "details": {"error": "DeviceNotRegistered"},
                }
                for x in _body(request)
            ]
        )  # fmt: skip
    )
    result = await send(db, user)
    assert result.sent == ["push"]
    assert result.failed == ["push"]
    assert [d["expo_push_token"] for d in [x async for x in db[DEVICES].find()]] == [
        "ExponentPushToken[good]"
    ]
    failed = [r for r in await log(db) if r["status"] == "failed"]
    assert len(failed) == 1
    assert failed[0]["error"] == "DeviceNotRegistered"


@respx.mock
async def test_expo_error_is_logged_as_a_failure_not_a_success(db: Database) -> None:
    user = await user_factory(db)
    await set_prefs(db, user, channels={"email": False})
    await add_device(db, user, "ExponentPushToken[a]")
    for failure in (
        httpx.Response(500, text="boom"),
        httpx.Response(200, text="not json"),
        httpx.Response(200, json={"errors": [{"code": "X"}]}),
        httpx.Response(200, json={"data": []}),  # wrong number of tickets
        httpx.ConnectError("down"),
    ):
        respx.post(PUSH).mock(
            side_effect=failure if isinstance(failure, Exception) else None,
            return_value=None if isinstance(failure, Exception) else failure,
        )
        result = await send(db, user)
        assert not result.ok
        assert result.sent == []
        assert result.failed == ["push"]
    rows = await log(db)
    assert len(rows) == 5
    assert {r["status"] for r in rows} == {"failed"}
    assert all(r["error"] for r in rows)
    assert await db[DEVICES].count_documents({}) == 1  # the token is kept


async def test_email_failure_is_logged(db: Database) -> None:
    class Failing:
        async def send(self, message: OutgoingEmail) -> None:
            raise AppError("provider_unavailable", 502, "The e-mail could not be sent.")

    previous = mail.set_transport(Failing())
    try:
        user = await user_factory(db)
        result = await send(db, user)
    finally:
        mail.set_transport(previous)
    assert result.failed == ["email"]
    assert result.sent == []
    rows = await log(db)
    assert [(r["channel"], r["status"], r["error"]) for r in rows] == [
        ("email", "failed", "provider_unavailable")
    ]


async def fill_today(db: Database, user: Document, count: int, at: Any) -> None:
    await db[NOTIFICATION_LOG].insert_many(
        [
            {
                "_id": uuid.uuid4(), "user_id": user["_id"], "notification_id": uuid.uuid4(),
                "kind": "alert_saved_trail", "channel": "email", "sent_at": at, "status": "sent",
            }
            for _ in range(count)
        ]
    )  # fmt: skip


async def test_daily_limit_of_20_is_enforced(db: Database, outbox: list[OutgoingEmail]) -> None:
    user = await user_factory(db)
    now = m.now().replace(hour=12)
    await fill_today(db, user, 19, now)
    assert (await send(db, user, now=now)).sent == ["email"]  # the 20th
    blocked = await send(db, user, now=now)
    assert blocked.skipped == "rate_limited"
    assert blocked.sent == []
    assert len(outbox) == 1
    limited = [r for r in await log(db) if r["status"] == "rate_limited"]
    assert [(r["channel"], r["kind"]) for r in limited] == [("email", "alert_saved_trail")]


async def test_rate_limited_entries_do_not_count_and_other_users_are_independent(
    db: Database, outbox: list[OutgoingEmail]
) -> None:
    busy, calm = await user_factory(db), await user_factory(db)
    now = m.now().replace(hour=12)
    await fill_today(db, busy, 20, now)
    assert (await send(db, busy, now=now)).skipped == "rate_limited"
    assert (await send(db, busy, now=now)).skipped == "rate_limited"
    assert (await send(db, calm, now=now)).sent == ["email"]


async def test_yesterdays_notifications_do_not_count(
    db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await user_factory(db)
    now = m.now()
    await fill_today(db, user, 30, now - timedelta(days=1, hours=1))
    assert (await send(db, user, now=now)).sent == ["email"]


async def test_one_notification_on_two_channels_counts_once(
    db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await user_factory(db)
    await add_device(db, user, "ExponentPushToken[a]")
    with respx.mock:
        respx.post(PUSH).mock(return_value=tickets("ok"))
        await send(db, user)
    assert len(await db[NOTIFICATION_LOG].distinct("notification_id")) == 1
    assert await db[NOTIFICATION_LOG].count_documents({}) == 2


async def sent_push(db: Database, user: Document, token: str, ticket: str, age: timedelta) -> None:
    await db[NOTIFICATION_LOG].insert_one(
        {
            "_id": uuid.uuid4(), "user_id": user["_id"], "notification_id": uuid.uuid4(),
            "kind": "alert_saved_trail", "channel": "push", "status": "sent", "token": token,
            "ticket_id": ticket, "receipt_checked": False, "sent_at": m.now() - age,
        }
    )  # fmt: skip


@respx.mock
async def test_receipts_delete_unregistered_tokens(db: Database) -> None:
    user = await user_factory(db)
    await add_device(db, user, "ExponentPushToken[good]")
    await add_device(db, user, "ExponentPushToken[dead]")
    await add_device(db, user, "ExponentPushToken[recent]")
    old = timedelta(minutes=20)
    await sent_push(db, user, "ExponentPushToken[good]", "t-good", old)
    await sent_push(db, user, "ExponentPushToken[dead]", "t-dead", old)
    await sent_push(db, user, "ExponentPushToken[recent]", "t-recent", timedelta(minutes=2))
    route = respx.post(RECEIPTS).mock(
        return_value=httpx.Response(
            200,
            json={
                "data": {
                    "t-good": {"status": "ok"},
                    "t-dead": {
                        "status": "error",
                        "message": "gone",
                        "details": {"error": "DeviceNotRegistered"},
                    },
                }
            },
        )
    )
    counts = await service.check_receipts(db)

    assert sorted(_body_ids(route)) == ["t-dead", "t-good"]  # the recent ticket waits
    assert counts == {"checked": 2, "removed": 1, "failed": 1, "errors": 0}
    tokens = {d["expo_push_token"] async for d in db[DEVICES].find()}
    assert tokens == {"ExponentPushToken[good]", "ExponentPushToken[recent]"}
    by_ticket = {r["ticket_id"]: r async for r in db[NOTIFICATION_LOG].find()}
    assert by_ticket["t-good"]["receipt_checked"] is True
    assert by_ticket["t-good"]["status"] == "sent"
    assert by_ticket["t-dead"]["status"] == "failed"
    assert by_ticket["t-dead"]["error"] == "DeviceNotRegistered"
    assert by_ticket["t-recent"]["receipt_checked"] is False

    again = await service.check_receipts(db)  # nothing left to check
    assert again["checked"] == 0
    assert route.call_count == 1


def _body_ids(route: Any) -> list[str]:
    import json

    ids: list[str] = json.loads(route.calls.last.request.content)["ids"]
    return ids


@respx.mock
async def test_receipt_errors_leave_tickets_for_the_next_run(db: Database) -> None:
    user = await user_factory(db)
    await add_device(db, user, "ExponentPushToken[a]")
    await sent_push(db, user, "ExponentPushToken[a]", "t-a", timedelta(minutes=30))
    respx.post(RECEIPTS).mock(return_value=httpx.Response(503))
    counts = await service.check_receipts(db)
    assert counts["errors"] == 1
    assert counts["checked"] == 0
    assert await db[DEVICES].count_documents({}) == 1
    row = await db[NOTIFICATION_LOG].find_one({"ticket_id": "t-a"})
    assert row is not None
    assert row["receipt_checked"] is False


@respx.mock
async def test_receipts_missing_after_24_hours_are_given_up(db: Database) -> None:
    user = await user_factory(db)
    await sent_push(db, user, "ExponentPushToken[a]", "t-old", timedelta(hours=30))
    await sent_push(db, user, "ExponentPushToken[b]", "t-new", timedelta(hours=1))
    respx.post(RECEIPTS).mock(return_value=httpx.Response(200, json={"data": {}}))
    await service.check_receipts(db)
    checked = {r["ticket_id"]: r["receipt_checked"] async for r in db[NOTIFICATION_LOG].find()}
    assert checked == {"t-old": True, "t-new": False}


@respx.mock
async def test_export_and_delete(db: Database, outbox: list[OutgoingEmail]) -> None:
    from montaro_api.modules.notifications import delete, export

    user, other = await user_factory(db), await user_factory(db)
    await add_device(db, user, "ExponentPushToken[a]")
    await add_device(db, other, "ExponentPushToken[b]")
    await set_prefs(db, user, trip_plan=False, channels={"push": False})
    respx.post(PUSH).mock(return_value=tickets("ok"))
    await send(db, user)
    await send(db, other)

    data = await export.export_user_data(db, user["_id"])
    assert [d["platform"] for d in data["devices"]] == ["android"]
    assert "expo_push_token" not in data["devices"][0]
    assert data["notification_preferences"]["trip_plan"] is False
    assert [(r["kind"], r["channel"], r["status"]) for r in data["notification_log"]] == [
        ("alert_saved_trail", "email", "sent")
    ]

    await delete.delete_user_data(db, user["_id"])
    assert await db[DEVICES].count_documents({"user_id": user["_id"]}) == 0
    assert await db[NOTIFICATION_PREFS].count_documents({"_id": user["_id"]}) == 0
    assert await db[NOTIFICATION_LOG].count_documents({"user_id": user["_id"]}) == 0
    assert await db[DEVICES].count_documents({"user_id": other["_id"]}) == 1
    assert await db[NOTIFICATION_LOG].count_documents({"user_id": other["_id"]}) == 2  # push+email
