"""Yearly recurring alerts: the window (also across New Year), validation and the public list."""

import math
from datetime import UTC, datetime
from typing import Any

import mapbox_vector_tile  # type: ignore[import-untyped]
import pytest
from factories import user_factory
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.alerts.service import in_window, month_day

from .conftest import ADMIN_URL, LAT, LON, make_alert, payload

LoginAs = Any


def tile_of(lon: float, lat: float, z: int) -> tuple[int, int]:
    n = 2**z
    x = int((lon + 180) / 360 * n)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return x, y


WINTER = {"type": "yearly", "from": "11-01", "until": "06-30"}


def freeze(
    monkeypatch: pytest.MonkeyPatch, year: int, month: int, day: int, hour: int = 12
) -> None:
    moment = datetime(year, month, day, hour, tzinfo=UTC)
    monkeypatch.setattr(m, "now", lambda: moment)


async def as_editor(db: Database, login_as: LoginAs) -> None:
    await login_as(await user_factory(db), roles=["editor"])


def at(year: int, month: int, day: int) -> str:
    return datetime(year, month, day, tzinfo=UTC).isoformat()


async def recurring(client: AsyncClient, **overrides: Any) -> dict[str, Any]:
    # Valid since 2020, so the validity interval never decides these tests.
    fields = {"published_at": at(2020, 1, 1), "valid_from": at(2020, 1, 1), "recurrence": WINTER}
    return await make_alert(client, **{**fields, **overrides})


async def listed_ids(client: AsyncClient) -> set[str]:
    response = await client.get("/api/v1/alerts")
    assert response.status_code == 200
    return {item["id"] for item in response.json()["items"]}


@pytest.mark.parametrize(
    ("today", "expected"),
    [
        ("01-15", True),
        ("07-15", False),
        ("11-01", True),
        ("06-30", True),
        ("07-01", False),
        ("10-31", False),
        ("12-31", True),
    ],
)
def test_window_across_new_year(today: str, expected: bool) -> None:
    assert in_window("11-01", "06-30", today) is expected


def test_window_inside_one_year() -> None:
    assert in_window("05-01", "09-30", "07-15")
    assert not in_window("05-01", "09-30", "10-01")


def test_today_uses_romania_time() -> None:
    # 22:30 UTC on 30 June is already 1 July in Romania (summer time, UTC+3).
    assert month_day(datetime(2026, 6, 30, 22, 30, tzinfo=UTC)) == "07-01"
    assert month_day(datetime(2026, 1, 15, 12, tzinfo=UTC)) == "01-15"


async def test_active_on_15_january_and_not_on_15_july(
    client: AsyncClient, db: Database, login_as: LoginAs, monkeypatch: pytest.MonkeyPatch
) -> None:
    await as_editor(db, login_as)
    created = await recurring(client)
    assert created["recurrence"] == WINTER

    freeze(monkeypatch, 2027, 1, 15)
    assert created["id"] in await listed_ids(client)
    response = await client.get("/api/v1/alerts", params={"include_expired": "true"})
    assert response.json()["items"][0]["active_now"] is True

    freeze(monkeypatch, 2027, 7, 15)
    assert created["id"] not in await listed_ids(client)
    response = await client.get("/api/v1/alerts", params={"include_expired": "true"})
    item = response.json()["items"][0]
    assert (item["id"], item["active_now"]) == (created["id"], False)
    assert item["recurrence"] == WINTER


async def test_window_does_not_extend_the_validity(
    client: AsyncClient, db: Database, login_as: LoginAs, monkeypatch: pytest.MonkeyPatch
) -> None:
    await as_editor(db, login_as)
    created = await recurring(client, valid_until=at(2026, 12, 31))
    freeze(monkeypatch, 2026, 12, 1)
    assert created["id"] in await listed_ids(client)
    freeze(monkeypatch, 2027, 1, 15)  # inside the window, after valid_until
    assert created["id"] not in await listed_ids(client)


async def test_alert_without_recurrence_is_active_all_year(
    client: AsyncClient, db: Database, login_as: LoginAs, monkeypatch: pytest.MonkeyPatch
) -> None:
    await as_editor(db, login_as)
    plain = await make_alert(client, published_at=at(2020, 1, 1), valid_from=at(2020, 1, 1))
    assert plain["recurrence"] is None
    freeze(monkeypatch, 2027, 7, 15)
    assert plain["id"] in await listed_ids(client)
    response = await client.get("/api/v1/alerts")
    assert response.json()["items"][0]["active_now"] is True


async def test_tile_follows_the_window(
    client: AsyncClient, db: Database, login_as: LoginAs, monkeypatch: pytest.MonkeyPatch
) -> None:
    await as_editor(db, login_as)
    created = await recurring(client)

    async def tile_ids() -> set[str]:
        x, y = tile_of(LON, LAT + 0.01, 12)
        response = await client.get(f"/api/v1/tiles/alerts/12/{x}/{y}.mvt")
        assert response.status_code == 200
        layer = mapbox_vector_tile.decode(response.content).get("alerts", {"features": []})
        return {f["properties"]["alert_id"] for f in layer["features"]}

    freeze(monkeypatch, 2027, 7, 15)
    assert await tile_ids() == set()
    freeze(monkeypatch, 2027, 1, 15)
    assert await tile_ids() == {created["id"]}


async def test_leap_day_is_accepted(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_editor(db, login_as)
    created = await recurring(
        client, recurrence={"type": "yearly", "from": "02-29", "until": "03-31"}
    )
    assert created["recurrence"] == {"type": "yearly", "from": "02-29", "until": "03-31"}


@pytest.mark.parametrize(
    "recurrence",
    [
        {"type": "yearly", "from": "04-31", "until": "06-30"},
        {"type": "yearly", "from": "11-01", "until": "02-30"},
        {"type": "yearly", "from": "13-01", "until": "06-30"},
        {"type": "yearly", "from": "1-1", "until": "06-30"},
        {"type": "yearly", "from": "2026-11-01", "until": "06-30"},
        {"type": "monthly", "from": "11-01", "until": "06-30"},
    ],
)
async def test_impossible_dates_give_422(
    client: AsyncClient, db: Database, login_as: LoginAs, recurrence: dict[str, str]
) -> None:
    await as_editor(db, login_as)
    response = await client.post(ADMIN_URL, json=payload(recurrence=recurrence))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_recurrence"


async def test_patch_sets_and_clears_the_recurrence(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    created = await make_alert(client)
    url = f"{ADMIN_URL}/{created['id']}"
    response = await client.patch(url, json={"recurrence": WINTER})
    assert (response.status_code, response.json()["recurrence"]) == (200, WINTER)
    response = await client.patch(url, json={"severity": "critical"})
    assert response.json()["recurrence"] == WINTER  # untouched when not sent
    response = await client.patch(url, json={"recurrence": {**WINTER, "until": "02-30"}})
    assert response.json()["error"]["code"] == "invalid_recurrence"
    response = await client.patch(url, json={"recurrence": None})
    assert (response.status_code, response.json()["recurrence"]) == (200, None)
