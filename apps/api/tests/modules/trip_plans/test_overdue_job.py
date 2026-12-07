"""The every-minute job with a fake clock: overdue e-mail to the contact and the reminder."""

import uuid
from datetime import timedelta
from typing import Any

import pytest
from factories import trail_factory, user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.mail import OutgoingEmail
from montaro_api.modules.live_share.schema import LIVE_SHARES
from montaro_api.modules.live_share.service import token_hash as live_hash
from montaro_api.modules.trip_plans import service
from montaro_api.modules.trip_plans.jobs import CRON_JOBS, JOBS
from montaro_api.modules.trip_plans.schema import TRIP_PLANS

from .conftest import NOW, TRIPS, LoginAs, iso, login

Outbox = list[OutgoingEmail]
RETURN = NOW + timedelta(hours=4)
GRACE = timedelta(minutes=60)


async def make_trip(db: Database, user: Document, trail: Document, **fields: Any) -> dict[str, Any]:
    trip: dict[str, Any] = {
        "_id": uuid.uuid4(),
        "user_id": user["_id"],
        "plan_id": None,
        "trail_id": trail["_id"],
        "start_at": NOW,
        "expected_return_at": RETURN,
        "contact": {"name": "Mihai Ionescu", "email": "mihai@exemplu.ro"},
        "notes": "",
        "status": "active",
        "token_hash": uuid.uuid4().bytes * 2,
        "live_share_token": None,
        "reminder_sent_at": None,
        "overdue_notified_at": None,
        "created_at": NOW,
        "updated_at": NOW,
        **fields,
    }
    await db[TRIP_PLANS].insert_one(trip)
    return trip


async def status_of(db: Database, trip: dict[str, Any]) -> str:
    stored = await db[TRIP_PLANS].find_one({"_id": trip["_id"]})
    assert stored is not None
    return str(stored["status"])


async def setup(db: Database, **user_fields: Any) -> tuple[Document, Document]:
    user = await user_factory(db, display_name="Ana Pop", **user_fields)
    trail = await trail_factory(db, name="Bușteni – Cabana Caraiman", slug="busteni-caraiman")
    return user, trail


def contact_mails(outbox: Outbox) -> list[OutgoingEmail]:
    return [mail for mail in outbox if mail.to == "mihai@exemplu.ro"]


async def test_nothing_is_sent_before_sixty_minutes(db: Database, outbox: Outbox) -> None:
    user, trail = await setup(db)
    trip = await make_trip(db, user, trail)
    just_before = RETURN + GRACE - timedelta(seconds=1)
    assert await service.notify_overdue(db, just_before) == {"overdue_notified": 0, "failed": 0}
    assert contact_mails(outbox) == []
    assert await status_of(db, trip) == "active"


async def test_sent_exactly_once_at_sixty_minutes(db: Database, outbox: Outbox) -> None:
    user, trail = await setup(db)
    trip = await make_trip(db, user, trail)
    at = RETURN + GRACE
    assert await service.notify_overdue(db, at) == {"overdue_notified": 1, "failed": 0}
    assert len(contact_mails(outbox)) == 1
    assert await status_of(db, trip) == "overdue_notified"
    stored = await db[TRIP_PLANS].find_one({"_id": trip["_id"]})
    assert stored is not None
    assert stored["overdue_notified_at"] == at
    for later in (at, at + timedelta(minutes=1), at + timedelta(hours=5)):
        assert await service.notify_overdue(db, later) == {"overdue_notified": 0, "failed": 0}
    assert len(contact_mails(outbox)) == 1


async def test_two_runs_at_the_same_time_send_one_mail(db: Database, outbox: Outbox) -> None:
    import asyncio

    user, trail = await setup(db)
    await make_trip(db, user, trail)
    at = RETURN + GRACE
    await asyncio.gather(service.notify_overdue(db, at), service.notify_overdue(db, at))
    assert len(contact_mails(outbox)) == 1


async def test_pending_declined_and_finished_plans_are_never_notified(
    db: Database, outbox: Outbox
) -> None:
    user, trail = await setup(db)
    for status in ("pending_contact_confirmation", "contact_declined", "completed", "cancelled"):
        await make_trip(db, user, trail, status=status)
    assert (await service.notify_overdue(db, RETURN + timedelta(days=2)))["overdue_notified"] == 0
    assert outbox == []


async def test_overdue_mail_has_everything_the_contact_needs(db: Database, outbox: Outbox) -> None:
    user, trail = await setup(db)
    token = service.new_token()
    await db[LIVE_SHARES].insert_one(
        {
            "_id": uuid.uuid4(), "user_id": user["_id"], "token_hash": live_hash(token),
            "label": "", "plan_id": None, "created_at": NOW,
            "expires_at": RETURN + timedelta(days=1), "ended_at": None, "status": "active",
        }
    )  # fmt: skip
    await make_trip(db, user, trail, live_share_token=token, notes="Plec de la cabană.")
    await service.notify_overdue(db, RETURN + GRACE)
    (mail,) = contact_mails(outbox)
    for text in (mail.text, mail.html):
        assert "Ana Pop" in text
        assert "Mihai Ionescu" in text
        assert "Bușteni" in text
        assert "http://localhost:3000/trails/busteni-caraiman" in text
        assert f"http://localhost:3000/live/{token}" in text
        assert "112" in text
        assert "0725 826 668" in text
        assert "Salvamont" in text
        assert "Plec de la cabană." in text
    local_start = NOW.astimezone(service.ROMANIA)
    local_return = RETURN.astimezone(service.ROMANIA)
    assert f"{local_start:%d.%m.%Y, %H:%M}" in mail.text
    assert f"{local_return:%d.%m.%Y, %H:%M}" in mail.text
    assert (
        "Montaro nu anunță automat serviciile de urgență. Dacă ești îngrijorat, sună la 112."
        in mail.text
    )
    assert "tel:+40725826668" in mail.html


async def test_overdue_mail_in_english(db: Database, outbox: Outbox) -> None:
    user, trail = await setup(db, locale="en")
    await make_trip(db, user, trail)
    await service.notify_overdue(db, RETURN + GRACE)
    (mail,) = contact_mails(outbox)
    assert (
        "Montaro does not automatically notify the emergency services. If you are worried, "
        "call 112." in mail.text
    )
    assert "National Mountain Rescue dispatch: 0725 826 668" in mail.text


async def test_no_live_link_without_an_active_share(db: Database, outbox: Outbox) -> None:
    user, trail = await setup(db)
    token = service.new_token()
    await db[LIVE_SHARES].insert_one(
        {
            "_id": uuid.uuid4(), "user_id": user["_id"], "token_hash": live_hash(token),
            "label": "", "plan_id": None, "created_at": NOW, "expires_at": NOW + timedelta(hours=2),
            "ended_at": None, "status": "active",
        }
    )  # fmt: skip
    await make_trip(db, user, trail, live_share_token=token)
    await make_trip(db, user, trail)
    await service.notify_overdue(db, RETURN + GRACE)
    assert len(contact_mails(outbox)) == 2
    for mail in outbox:
        assert "/live/" not in mail.text
        assert "Partajare în timp real" not in mail.text


async def test_failed_mail_is_retried_not_lost(
    db: Database, outbox: Outbox, monkeypatch: pytest.MonkeyPatch
) -> None:
    user, trail = await setup(db)
    trip = await make_trip(db, user, trail)
    real = service.send_email

    async def broken(*args: Any, **kwargs: Any) -> None:
        raise AppError("provider_unavailable", 502, "The e-mail could not be sent.")

    monkeypatch.setattr(service, "send_email", broken)
    at = RETURN + GRACE
    assert await service.notify_overdue(db, at) == {"overdue_notified": 0, "failed": 1}
    assert await status_of(db, trip) == "active"
    monkeypatch.setattr(service, "send_email", real)
    assert await service.notify_overdue(db, at + timedelta(minutes=1)) == {
        "overdue_notified": 1,
        "failed": 0,
    }
    assert len(contact_mails(outbox)) == 1


# --- check-in, extend and cancel stop the notification ------------------------------------------


async def active_trip(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> dict[str, Any]:
    """A real plan created through the API and accepted, with its return time moved to NOW."""
    user = await login(db, login_as)
    trail = await trail_factory(db)
    trip = await make_trip(db, user, trail)
    return trip


async def test_check_in_stops_the_notification(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    trip = await active_trip(client, db, login_as, outbox)
    assert (await client.post(f"{TRIPS}/{trip['_id']}/check-in")).status_code == 200
    await service.notify_overdue(db, RETURN + GRACE)
    assert outbox == []
    assert await status_of(db, trip) == "completed"


async def test_cancel_stops_the_notification(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    trip = await active_trip(client, db, login_as, outbox)
    assert (await client.post(f"{TRIPS}/{trip['_id']}/cancel")).status_code == 200
    await service.notify_overdue(db, RETURN + GRACE)
    assert outbox == []


async def test_extend_postpones_the_notification(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    user = await login(db, login_as)
    trail = await trail_factory(db)
    base = service.m.now() + timedelta(hours=2)
    trip = await make_trip(
        db, user, trail, start_at=base - timedelta(hours=1), expected_return_at=base
    )
    new = base + timedelta(hours=3)
    path = f"{TRIPS}/{trip['_id']}/extend"
    assert (await client.post(path, json={"expected_return_at": iso(new)})).status_code == 200
    await service.notify_overdue(db, base + GRACE + timedelta(minutes=5))
    assert outbox == []
    assert await status_of(db, trip) == "active"
    await service.notify_overdue(db, new + GRACE)
    assert len(contact_mails(outbox)) == 1


async def test_extend_after_the_notification_is_refused(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    user = await login(db, login_as)
    trail = await trail_factory(db)
    trip = await make_trip(db, user, trail, status="overdue_notified")
    later = iso(service.m.now() + timedelta(days=1))
    response = await client.post(
        f"{TRIPS}/{trip['_id']}/extend", json={"expected_return_at": later}
    )
    assert response.status_code == 409
    # The person can still say they are back.
    assert (await client.post(f"{TRIPS}/{trip['_id']}/check-in")).json() == {"status": "completed"}


# --- reminder 15 minutes before ------------------------------------------------------------------


async def test_reminder_15_minutes_before_once(db: Database, outbox: Outbox) -> None:
    user, trail = await setup(db, email="ana@exemplu.ro")
    trip = await make_trip(db, user, trail)
    assert await service.send_reminders(db, RETURN - timedelta(minutes=16)) == {"reminders_sent": 0}
    assert await service.send_reminders(db, RETURN - timedelta(minutes=15)) == {"reminders_sent": 1}
    assert [mail.to for mail in outbox] == ["ana@exemplu.ro"]
    assert "/trip-plans" in outbox[0].text
    assert await service.send_reminders(db, RETURN - timedelta(minutes=14)) == {"reminders_sent": 0}
    assert len(outbox) == 1
    assert await status_of(db, trip) == "active"


async def test_reminder_skips_pending_and_respects_preferences(
    db: Database, outbox: Outbox
) -> None:
    user, trail = await setup(db)
    await make_trip(db, user, trail, status="pending_contact_confirmation")
    other = await user_factory(db)
    await make_trip(db, other, trail)
    from montaro_api.modules.notifications.schema import NOTIFICATION_PREFS

    await db[NOTIFICATION_PREFS].insert_one(
        {
            "_id": other["_id"],
            "prefs": {
                "alerts_saved_trails": True, "trip_plan": False, "community_replies": True,
                "product_news": False, "channels": {"push": True, "email": True},
            },
        }
    )  # fmt: skip
    result = await service.send_reminders(db, RETURN - timedelta(minutes=10))
    assert result == {"reminders_sent": 0}
    assert outbox == []


def test_job_is_registered_every_minute() -> None:
    assert [job.__name__ for job in JOBS] == ["check_trip_plans"]
    (cron_job,) = CRON_JOBS
    assert cron_job.coroutine is JOBS[0]
    assert cron_job.minute is None
