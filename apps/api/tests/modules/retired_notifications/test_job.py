"""Retired-trail notifications: who is told, once, respecting preferences (e-mail is captured)."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from montaro_api.core.db import Database, Document
from montaro_api.core.mail import OutgoingEmail
from montaro_api.modules.notifications.schema import NOTIFICATION_PREFS
from montaro_api.modules.retired_notifications import delete, jobs, schema, service
from montaro_api.modules.saved_trails.schema import SAVED_TRAILS
from tests.factories import trail_factory, user_factory

NOW = datetime(2026, 12, 7, 7, 0, tzinfo=UTC)  # 09:00 in Romania (UTC+2)


async def retired_trail(db: Database, days_ago: float, **overrides: object) -> Document:
    return await trail_factory(
        db,
        status="retired",
        retired_at=NOW - timedelta(days=days_ago),
        name="Omu prin Valea Cerbului",
        **overrides,
    )


async def save(db: Database, user: Document, trail: Document) -> None:
    await db[SAVED_TRAILS].insert_one(
        {"_id": uuid.uuid4(), "user_id": user["_id"], "trail_id": trail["_id"], "saved_at": NOW}
    )


async def email_user(db: Database, **overrides: object) -> Document:
    user = await user_factory(db, **overrides)
    await db[NOTIFICATION_PREFS].update_one(
        {"_id": user["_id"]},
        {"$set": {"prefs": {"channels": {"push": False, "email": True}}}},
        upsert=True,
    )
    return user


async def test_trail_retired_yesterday_notifies_both_savers_exactly_once_each(
    db: Database, outbox: list[OutgoingEmail]
) -> None:
    trail = await retired_trail(db, 1, slug="omu-valea-cerbului")
    ana = await email_user(db, email="ana@exemplu.ro")
    dan = await email_user(db, email="dan@exemplu.ro", locale="en")
    for user in (ana, dan):
        await save(db, user, trail)

    counts = await service.notify_retired_trails(db, now=NOW)

    assert counts == {"trails": 1, "notified": 2, "skipped": 0}
    assert len(outbox) == 2
    by_to = {mail.to: mail for mail in outbox}
    assert by_to["ana@exemplu.ro"].subject == "Un traseu salvat a fost retras"
    assert (
        "«Omu prin Valea Cerbului» nu mai apare în OpenStreetMap din 06.12.2026. "
        "Verifică situația înainte să pleci."
    ) in by_to["ana@exemplu.ro"].text
    assert by_to["dan@exemplu.ro"].subject == "A saved trail was retired"
    assert "“Omu prin Valea Cerbului” has not been in OpenStreetMap since 2026-12-06." in (
        by_to["dan@exemplu.ro"].text
    )
    assert "http://localhost:3000/trails/omu-valea-cerbului" in by_to["ana@exemplu.ro"].html
    assert await db[schema.RETIRED_NOTIFICATIONS].count_documents({}) == 2
    # The trail stays in the users' lists.
    assert await db[SAVED_TRAILS].count_documents({}) == 2


async def test_running_again_does_not_notify_again(
    db: Database, outbox: list[OutgoingEmail]
) -> None:
    trail = await retired_trail(db, 1)
    await save(db, await email_user(db), trail)

    await service.notify_retired_trails(db, now=NOW)
    again = await service.notify_retired_trails(db, now=NOW + timedelta(days=1))

    assert again == {"trails": 1, "notified": 0, "skipped": 0}
    assert len(outbox) == 1


async def test_disabled_preference_stops_the_notification(
    db: Database, outbox: list[OutgoingEmail]
) -> None:
    trail = await retired_trail(db, 1)
    user = await email_user(db)
    await save(db, user, trail)
    await db[NOTIFICATION_PREFS].update_one(
        {"_id": user["_id"]}, {"$set": {"prefs.alerts_saved_trails": False}}
    )

    counts = await service.notify_retired_trails(db, now=NOW)

    assert counts["notified"] == 0
    assert counts["skipped"] == 1
    assert outbox == []
    assert await db[schema.RETIRED_NOTIFICATIONS].count_documents({}) == 0


async def test_trail_retired_ten_days_ago_is_not_notified(
    db: Database, outbox: list[OutgoingEmail]
) -> None:
    await save(db, await email_user(db), await retired_trail(db, 10))

    counts = await service.notify_retired_trails(db, now=NOW)

    assert counts == {"trails": 0, "notified": 0, "skipped": 0}
    assert outbox == []


async def test_active_trails_and_unsaved_trails_are_ignored(
    db: Database, outbox: list[OutgoingEmail]
) -> None:
    active = await trail_factory(db)
    await save(db, await email_user(db), active)
    await retired_trail(db, 1)  # nobody saved it

    counts = await service.notify_retired_trails(db, now=NOW)

    assert counts["notified"] == 0
    assert outbox == []


async def test_missing_name_shows_as_unknown(db: Database) -> None:
    trail = await retired_trail(db, 1)
    trail.pop("name")
    body = service.build_body(trail)
    assert body["ro"].startswith("«necunoscut» nu mai apare")
    assert body["en"].startswith("“unknown” has not been")


async def test_daily_job_runs_only_at_nine_in_romania(
    db: Database, outbox: list[OutgoingEmail], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(jobs, "get_client", lambda: None)
    monkeypatch.setattr(jobs, "database_of", lambda _client: db)
    await save(db, await email_user(db), await retired_trail(db, 1))
    assert await jobs.notify_retired_trails_daily({}, now=NOW - timedelta(hours=1)) is None
    assert outbox == []

    result = await jobs.notify_retired_trails_daily({}, now=NOW)

    assert result is not None
    assert result["notified"] == 1
    assert len(outbox) == 1
    assert jobs.CRON_JOBS and jobs.notify_retired_trails_job in jobs.JOBS


async def test_delete_user_data_removes_only_that_users_rows(db: Database) -> None:
    trail = await retired_trail(db, 1)
    ana, dan = await email_user(db), await email_user(db)
    for user in (ana, dan):
        await db[schema.RETIRED_NOTIFICATIONS].insert_one(
            {"_id": uuid.uuid4(), "trail_id": trail["_id"], "user_id": user["_id"],
             "notified_at": NOW}
        )  # fmt: skip

    await delete.delete_user_data(db, ana["_id"])

    rows = [r async for r in db[schema.RETIRED_NOTIFICATIONS].find()]
    assert [r["user_id"] for r in rows] == [dan["_id"]]
