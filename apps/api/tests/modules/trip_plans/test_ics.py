"""The .ics file of a trip plan: valid iCalendar, UTC times, alarm, owner only, no contact data."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from factories import trail_factory
from httpx import AsyncClient
from icalendar import Calendar
from montaro_api.core.db import Database
from montaro_api.modules.trip_plans.ics import build_ics
from montaro_api.modules.trip_plans.schema import TRIP_PLANS

from .conftest import TRIPS, LoginAs, body, create, login


def events(raw: bytes) -> list[Any]:
    """VEVENTs of a file, parsed with the icalendar library (its typing is too loose for mypy)."""
    found: list[Any] = Calendar.from_ical(raw).walk("VEVENT")
    return found


def alarms_of(raw: bytes) -> list[Any]:
    found: list[Any] = Calendar.from_ical(raw).walk("VALARM")
    return found


async def active_trip(client: AsyncClient, db: Database, name: str = "Bușteni – Omu") -> str:
    trail = await trail_factory(db, name=name, slug="busteni-omu")
    created = await create(client, body(trail["_id"]))
    await db[TRIP_PLANS].update_one(
        {"_id": uuid.UUID(created["id"])}, {"$set": {"status": "active"}}
    )
    return str(created["id"])


async def test_calendar_file_is_valid_and_in_utc(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: list[object]
) -> None:
    await login(db, login_as)
    trip_id = await active_trip(client, db)
    stored = await db[TRIP_PLANS].find_one({"_id": uuid.UUID(trip_id)})
    assert stored is not None

    response = await client.get(f"{TRIPS}/{trip_id}/calendar.ics")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/calendar")
    assert "attachment" in response.headers["content-disposition"]

    found = events(response.content)
    assert len(found) == 1
    event = found[0]
    assert event["DTSTART"].dt == stored["start_at"].replace(tzinfo=UTC, microsecond=0)
    assert event["DTEND"].dt == stored["expected_return_at"].replace(tzinfo=UTC, microsecond=0)
    assert event["DTSTART"].dt.utcoffset() == timedelta(0)
    assert b"DTSTART:" in response.content and b"Z\r\n" in response.content
    assert str(event["SUMMARY"]) == "Tură: Bușteni – Omu"
    description = str(event["DESCRIPTION"])
    assert "/safety/trip-plans" in description
    assert "Confirmă întoarcerea în Montaro" in description
    assert str(event["UID"]) == f"trip-plan-{trip_id}@montaro"


async def test_alarm_is_30_minutes_before_return(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: list[object]
) -> None:
    await login(db, login_as)
    trip_id = await active_trip(client, db)
    response = await client.get(f"{TRIPS}/{trip_id}/calendar.ics")
    event = events(response.content)[0]
    alarms = alarms_of(response.content)
    assert len(alarms) == 1
    assert alarms[0]["TRIGGER"].dt == event["DTEND"].dt - timedelta(minutes=30)
    assert str(alarms[0]["ACTION"]) == "DISPLAY"


async def test_uid_is_stable(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: list[object]
) -> None:
    await login(db, login_as)
    trip_id = await active_trip(client, db)
    first = await client.get(f"{TRIPS}/{trip_id}/calendar.ics")
    second = await client.get(f"{TRIPS}/{trip_id}/calendar.ics")
    assert events(first.content)[0]["UID"] == events(second.content)[0]["UID"]


async def test_file_has_no_contact_data(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: list[object]
) -> None:
    await login(db, login_as)
    trip_id = await active_trip(client, db)
    text = (await client.get(f"{TRIPS}/{trip_id}/calendar.ics")).text
    assert "Mihai" not in text
    assert "mihai@exemplu.ro" not in text
    assert "Cabana Caraiman" not in text  # the notes stay private too


async def test_someone_elses_plan_is_404(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: list[object]
) -> None:
    await login(db, login_as)
    trip_id = await active_trip(client, db)
    await login(db, login_as, email="altcineva@exemplu.ro")
    response = await client.get(f"{TRIPS}/{trip_id}/calendar.ics")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
    missing = await client.get(f"{TRIPS}/{uuid.uuid4()}/calendar.ics")
    assert missing.status_code == 404


async def test_requires_login(client: AsyncClient, db: Database) -> None:
    assert (await client.get(f"{TRIPS}/{uuid.uuid4()}/calendar.ics")).status_code == 401


async def test_only_active_plans(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: list[object]
) -> None:
    await login(db, login_as)
    trail = await trail_factory(db)
    created = await create(client, body(trail["_id"]))  # still pending the contact's answer
    response = await client.get(f"{TRIPS}/{created['id']}/calendar.ics")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "trip_plan_not_active"


def test_special_characters_are_escaped_and_long_lines_folded() -> None:
    stamp = datetime(2026, 7, 14, 6, 0, tzinfo=UTC)
    raw = build_ics(
        trip_id=uuid.uuid4(),
        name="Pas; cu, virgulă \\ și un nume foarte lung " * 4,
        start_at=stamp,
        expected_return_at=stamp + timedelta(hours=4),
        created_at=stamp,
        updated_at=stamp,
        plan_url="https://montaro.example/safety/trip-plans",
        locale="en",
    )
    assert all(len(line) <= 75 for line in raw.split(b"\r\n"))
    summary = str(events(raw)[0]["SUMMARY"])
    assert summary.startswith("Trip: Pas; cu, virgulă \\ și")
