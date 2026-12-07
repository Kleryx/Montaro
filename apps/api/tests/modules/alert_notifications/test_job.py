"""Alert notifications on saved trails: who is told, once, preferences, daily cap (Expo mocked)."""

import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
import respx
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.alert_notifications import delete, jobs, schema, service
from montaro_api.modules.alerts.schema import ALERTS
from montaro_api.modules.alerts.service import aware
from montaro_api.modules.notifications.schema import DEVICES, NOTIFICATION_PREFS
from montaro_api.modules.notifications.settings import get_notification_settings
from montaro_api.modules.saved_trails.schema import SAVED_TRAILS
from tests.factories import trail_factory, user_factory

PUSH = "https://exp.host/--/api/v2/push/send"
NOW = datetime(2026, 12, 7, 10, 0, tzinfo=UTC)
# Around Bucegi (lon, lat); 1 degree of longitude is about 78 km here.
LON, LAT = 25.46, 45.40
TRAIL = {"type": "MultiLineString", "coordinates": [[[LON, LAT], [LON, LAT + 0.02]]]}


def point(east_m: float = 0.0) -> dict[str, Any]:
    return {"type": "Point", "coordinates": [LON + east_m / 78_000, LAT + 0.01]}


@pytest.fixture(autouse=True)
def fresh_settings() -> Any:
    get_notification_settings.cache_clear()
    yield
    get_notification_settings.cache_clear()


@pytest.fixture
def expo() -> Any:
    """Expo push, mocked: every message gets an `ok` ticket. Yields the sent messages."""
    sent: list[dict[str, Any]] = []

    def reply(request: httpx.Request) -> httpx.Response:
        messages = json.loads(request.content)
        sent.extend(messages)
        return httpx.Response(200, json={"data": [{"status": "ok", "id": "t"} for _ in messages]})

    with respx.mock(assert_all_called=False) as router:
        router.post(PUSH).mock(side_effect=reply)
        yield sent


async def push_user(db: Database, locale: str = "ro", **prefs: Any) -> Document:
    user = await user_factory(db, locale=locale)
    await db[DEVICES].insert_one(
        {
            "_id": uuid.uuid4(),
            "user_id": user["_id"],
            "expo_push_token": f"ExponentPushToken[{uuid.uuid4().hex}]",
            "platform": "android",
            "locale": locale,
            "created_at": NOW,
            "last_seen_at": NOW,
        }
    )
    await db[NOTIFICATION_PREFS].update_one(
        {"_id": user["_id"]},
        {"$set": {"prefs": {"channels": {"push": True, "email": False}, **prefs}}},
        upsert=True,
    )
    return user


async def save(db: Database, user: Document, trail: Document) -> None:
    await db[SAVED_TRAILS].insert_one(
        {"_id": uuid.uuid4(), "user_id": user["_id"], "trail_id": trail["_id"], "saved_at": NOW}
    )


async def make_trail(db: Database, **overrides: Any) -> Document:
    values: dict[str, Any] = {"geom": TRAIL, "name": "Valea Albă", "slug": "valea-alba"}
    return await trail_factory(db, **{**values, **overrides})


async def make_alert(db: Database, **overrides: Any) -> Document:
    stamp = NOW - timedelta(minutes=2)
    doc: Document = {
        "_id": uuid.uuid4(),
        "type": "rockfall",
        "severity": "critical",
        "title": {"ro": "Căderi de pietre", "en": "Rockfall"},
        "body": {"ro": "Porțiune închisă.", "en": "Section closed."},
        "source": {"name": "Salvamont Bușteni", "url": "https://salvamont.example/anunt"},
        "published_at": stamp,
        "valid_from": stamp,
        "valid_until": None,
        "expired_at": None,
        "geometry": point(),
        "trail_ids": [],
        "area_ids": [],
        "created_at": stamp,
        "updated_at": stamp,
        **overrides,
    }
    await db[ALERTS].insert_one(doc)
    return doc


async def run(db: Database, now: datetime = NOW) -> dict[str, int]:
    async with httpx.AsyncClient() as client:
        return await service.notify_new_alerts(db, now=now, client=client)


async def test_new_critical_alert_on_a_trail_saved_by_two_users_sends_two_notifications(
    db: Database, expo: list[dict[str, Any]]
) -> None:
    trail = await make_trail(db)
    ana, dan = await push_user(db), await push_user(db, locale="en")
    for user in (ana, dan):
        await save(db, user, trail)
    await make_alert(db)

    counts = await run(db)

    assert counts == {"alerts": 1, "notified": 2, "grouped": 0, "skipped": 0}
    by_title = {msg["title"]: msg for msg in expo}
    ro = by_title["Critic: Căderi de pietre"]
    assert ro["body"] == "Pe traseul salvat «Valea Albă». Sursa: Salvamont Bușteni."
    assert ro["data"] == {
        "url": "http://localhost:3000/trails/valea-alba",
        "kind": "alert_saved_trail",
    }
    en = by_title["Critical: Rockfall"]
    assert en["body"] == "On your saved trail “Valea Albă”. Source: Salvamont Bușteni."
    assert await db[schema.ALERT_NOTIFICATIONS].count_documents({}) == 2


async def test_updating_the_same_alert_does_not_send_again(
    db: Database, expo: list[dict[str, Any]]
) -> None:
    trail = await make_trail(db)
    await save(db, await push_user(db), trail)
    alert = await make_alert(db)
    await run(db)

    later = NOW + timedelta(minutes=5)
    await db[ALERTS].update_one(
        {"_id": alert["_id"]},
        {"$set": {"updated_at": later - timedelta(minutes=1), "title.ro": "Căderi de pietre mari"}},
    )
    again = await run(db, later)

    assert again["alerts"] == 1
    assert again["notified"] == 0
    assert len(expo) == 1


async def test_disabled_preference_stops_the_notification(
    db: Database, expo: list[dict[str, Any]]
) -> None:
    trail = await make_trail(db)
    await save(db, await push_user(db, alerts_saved_trails=False), trail)
    await make_alert(db)

    counts = await run(db)

    assert counts["notified"] == 0
    assert counts["skipped"] == 1
    assert expo == []
    assert await db[schema.ALERT_NOTIFICATIONS].count_documents({}) == 0


async def test_sixth_alert_of_the_day_becomes_the_group_message(
    db: Database, expo: list[dict[str, Any]]
) -> None:
    user = await push_user(db)
    trail = await make_trail(db)
    await save(db, user, trail)
    for i in range(5):
        await make_alert(db, title={"ro": f"Alertă {i}", "en": f"Alert {i}"})
    first = await run(db)
    assert first["notified"] == 5

    await make_alert(db, updated_at=NOW + timedelta(minutes=4))
    second = await run(db, NOW + timedelta(minutes=5))

    assert second == {"alerts": 1, "notified": 0, "grouped": 1, "skipped": 0}
    assert len(expo) == 6
    assert expo[-1]["title"] == "Încă o alertă pe traseele tale salvate"
    assert expo[-1]["data"]["url"] == "http://localhost:3000/saved"
    rows = [r async for r in db[schema.ALERT_NOTIFICATIONS].find({"grouped": True})]
    assert len(rows) == 1


async def test_many_alerts_in_one_run_send_five_and_one_group(
    db: Database, expo: list[dict[str, Any]]
) -> None:
    user = await push_user(db)
    await save(db, user, await make_trail(db))
    for i in range(8):
        await make_alert(db, title={"ro": f"Alertă {i}", "en": f"Alert {i}"})

    counts = await run(db)

    assert counts == {"alerts": 8, "notified": 5, "grouped": 1, "skipped": 0}
    assert expo[-1]["title"] == "Încă 3 alerte pe traseele tale salvate"


async def test_info_alerts_are_not_notified(db: Database, expo: list[dict[str, Any]]) -> None:
    await save(db, await push_user(db), await make_trail(db))
    await make_alert(db, severity="info")

    counts = await run(db)

    assert counts["alerts"] == 0
    assert expo == []


async def test_only_trails_linked_or_within_200_m(db: Database, expo: list[dict[str, Any]]) -> None:
    near, linked, far = await push_user(db), await push_user(db), await push_user(db)
    await save(db, near, await make_trail(db, slug="aproape"))
    far_geom = {
        "type": "MultiLineString",
        "coordinates": [[[LON + 0.02, LAT], [LON + 0.02, LAT + 0.02]]],  # about 1.5 km east
    }
    linked_trail = await make_trail(db, slug="legat", geom=far_geom)
    await save(db, linked, linked_trail)
    await save(db, far, await make_trail(db, slug="departe", geom=far_geom))
    await make_alert(db, geometry=point(150), trail_ids=[linked_trail["_id"]])

    counts = await run(db)

    assert counts["notified"] == 2
    urls = sorted(msg["data"]["url"] for msg in expo)
    assert urls == ["http://localhost:3000/trails/aproape", "http://localhost:3000/trails/legat"]


async def test_expired_old_and_future_alerts_are_ignored(
    db: Database, expo: list[dict[str, Any]]
) -> None:
    await save(db, await push_user(db), await make_trail(db))
    await make_alert(db, expired_at=NOW - timedelta(minutes=1))
    await make_alert(db, valid_until=NOW - timedelta(minutes=1))
    await make_alert(db, valid_from=NOW + timedelta(days=1))
    await make_alert(db, updated_at=NOW - timedelta(days=2))  # before the first-run lookback

    counts = await run(db)

    assert counts["alerts"] == 0
    assert expo == []


async def test_state_remembers_the_last_check(db: Database, expo: list[dict[str, Any]]) -> None:
    await save(db, await push_user(db), await make_trail(db))
    await run(db)
    state = await db[schema.ALERT_NOTIFICATION_STATE].find_one({"_id": schema.STATE_ID})
    assert state is not None
    assert aware(state["last_checked_at"]) == NOW

    # Created before the last check: already looked at, not picked up again.
    await make_alert(db, updated_at=NOW - timedelta(minutes=10))
    counts = await run(db, NOW + timedelta(minutes=5))

    assert counts["alerts"] == 0
    assert expo == []


async def test_missing_trail_name_and_english_title_fall_back(db: Database) -> None:
    alert = await make_alert(db, severity="warning", title={"ro": "Urs în zonă", "en": None})
    title, body = service.build_message(alert, {"slug": "x"})
    assert title == {"ro": "Avertizare: Urs în zonă", "en": "Warning: Urs în zonă"}
    assert body["ro"] == "Pe traseul salvat «necunoscut». Sursa: Salvamont Bușteni."
    assert body["en"] == "On your saved trail “unknown”. Source: Salvamont Bușteni."


def test_group_title_uses_romanian_plurals() -> None:
    assert service.group_title(1)["ro"] == "Încă o alertă pe traseele tale salvate"
    assert service.group_title(2)["ro"] == "Încă 2 alerte pe traseele tale salvate"
    assert service.group_title(20)["ro"] == "Încă 20 de alerte pe traseele tale salvate"
    assert service.group_title(101)["ro"] == "Încă 101 alerte pe traseele tale salvate"
    assert service.group_title(1)["en"] == "1 more alert on your saved trails"
    assert service.group_title(3)["en"] == "3 more alerts on your saved trails"


async def test_job_is_registered_every_five_minutes(
    db: Database, expo: list[dict[str, Any]], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(jobs, "get_client", lambda: None)
    monkeypatch.setattr(jobs, "database_of", lambda _client: db)
    result = await jobs.notify_saved_trail_alerts({})
    assert result["alerts"] == 0
    assert jobs.notify_saved_trail_alerts in jobs.JOBS
    assert jobs.CRON_JOBS[0].minute == set(range(0, 60, 5))


async def test_delete_user_data_removes_only_that_users_rows(db: Database) -> None:
    ana, dan = await user_factory(db), await user_factory(db)
    for user in (ana, dan):
        await db[schema.ALERT_NOTIFICATIONS].insert_one(
            {"_id": uuid.uuid4(), "alert_id": uuid.uuid4(), "user_id": user["_id"],
             "notified_at": m.now(), "grouped": False}
        )  # fmt: skip

    await delete.delete_user_data(db, ana["_id"])

    rows = [r async for r in db[schema.ALERT_NOTIFICATIONS].find()]
    assert [r["user_id"] for r in rows] == [dan["_id"]]
