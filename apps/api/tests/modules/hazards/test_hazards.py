"""Create, validation, expiry, confirmations, moderation and data export/delete."""

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from factories import trail_factory, user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.modules.hazards.delete import delete_user_data
from montaro_api.modules.hazards.export import export_user_data
from montaro_api.modules.hazards.moderation import HANDLERS
from montaro_api.modules.hazards.schema import HAZARD_CONFIRMATIONS, HAZARDS

from .conftest import LAT, LON, URL, body, report, verified_user

LoginAs = Any


async def code(response: Any) -> str:
    return str(response.json()["error"]["code"])


async def as_user(db: Database, login_as: LoginAs, **fields: Any) -> dict[str, Any]:
    user = await verified_user(db, **fields)
    await login_as(user)
    return user


async def test_create_returns_the_hazard(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await as_user(db, login_as, display_name="Ana Pop")
    created = await report(client)
    assert set(created) == {
        "id", "type", "geometry", "observed_at", "expires_at", "text", "author", "confirmations",
        "status",
    }  # fmt: skip
    assert created["author"] == {"id": str(user["_id"]), "display_name": "Ana Pop"}
    assert created["confirmations"] == 0
    assert created["status"] == "visible"


async def test_requires_session_and_verified_email(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    assert (await client.post(URL, json=body())).status_code == 401
    await login_as(await user_factory(db))
    response = await client.post(URL, json=body())
    assert (response.status_code, await code(response)) == (403, "email_not_verified")


async def test_observed_at_window(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_user(db, login_as)
    future = await client.post(URL, json=body(hours_ago=-1))
    assert (future.status_code, await code(future)) == (422, "invalid_observed_at")
    too_old = await client.post(URL, json=body(hours_ago=24 * 7 + 1))
    assert (too_old.status_code, await code(too_old)) == (422, "invalid_observed_at")
    assert (await client.post(URL, json=body(hours_ago=24 * 7 - 1))).status_code == 201


@pytest.mark.parametrize("text", ["", "   ", "x" * 501])
async def test_text_is_validated(
    client: AsyncClient, db: Database, login_as: LoginAs, text: str
) -> None:
    await as_user(db, login_as)
    assert (await client.post(URL, json=body(text=text))).status_code == 422
    assert (await client.post(URL, json=body(text="x" * 500))).status_code == 201


@pytest.mark.parametrize(
    ("geometry", "error"),
    [
        ({"type": "LineString", "coordinates": [[25.0, 45.0], [25.1, 45.1]]}, "invalid_geometry"),
        ({"type": "Point", "coordinates": []}, "invalid_geometry"),
        ({"type": "Point", "coordinates": [2.35, 48.85]}, "outside_coverage"),
    ],
)
async def test_geometry_is_validated(
    client: AsyncClient, db: Database, login_as: LoginAs, geometry: Any, error: str
) -> None:
    await as_user(db, login_as)
    response = await client.post(URL, json=body(geometry=geometry))
    assert (response.status_code, await code(response)) == (422, error)


async def test_type_is_validated(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_user(db, login_as)
    assert (await client.post(URL, json=body(type="dragon"))).status_code == 422


async def test_five_reports_a_day(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_user(db, login_as)
    for _ in range(5):
        await report(client)
    response = await client.post(URL, json=body())
    assert (response.status_code, await code(response)) == (429, "rate_limited")


@pytest.mark.parametrize(
    ("kind", "days"),
    [("bear", 7), ("sheepdog", 30), ("infrastructure", 14), ("rockfall", 14), ("other", 14)],
)
async def test_expiry_by_type(
    client: AsyncClient, db: Database, login_as: LoginAs, kind: str, days: int
) -> None:
    await as_user(db, login_as)
    created = await report(client, type=kind, hours_ago=5)
    observed = datetime.fromisoformat(created["observed_at"])
    assert datetime.fromisoformat(created["expires_at"]) - observed == timedelta(days=days)


async def test_expired_reports_do_not_show(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    stays = await report(client)
    gone = await report(client, type="rockfall")
    await db[HAZARDS].update_one(
        {"_id": __import__("uuid").UUID(gone["id"])},
        {"$set": {"expires_at": datetime.now(UTC) - timedelta(seconds=1)}},
    )
    items = (await client.get(URL)).json()["items"]
    assert [i["id"] for i in items] == [stays["id"]]


async def test_bbox_and_trail_filters(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_user(db, login_as)
    trail = await trail_factory(
        db,
        geom={"type": "MultiLineString", "coordinates": [[[LON, LAT - 0.01], [LON, LAT + 0.01]]]},
    )
    near = await report(
        client, geometry={"type": "Point", "coordinates": [LON + 150 / 78_000, LAT]}
    )
    await report(client, geometry={"type": "Point", "coordinates": [LON + 250 / 78_000, LAT]})
    far = await report(client, geometry={"type": "Point", "coordinates": [24.0, 46.5]})

    in_box = (await client.get(URL, params={"bbox": "25.4,45.3,25.5,45.5"})).json()["items"]
    assert far["id"] not in {i["id"] for i in in_box}
    assert len(in_box) == 2
    on_trail = (await client.get(URL, params={"trail_slug": trail["slug"]})).json()["items"]
    assert [i["id"] for i in on_trail] == [near["id"]]
    assert (await client.get(URL, params={"trail_slug": "nu-exista"})).status_code == 404
    assert (await client.get(URL, params={"bbox": "1,2,3"})).status_code == 422


async def test_confirm_once_per_user(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_user(db, login_as)
    created = await report(client)
    url = f"{URL}/{created['id']}/confirm"
    # The author cannot confirm their own report.
    own = await client.post(url)
    assert (own.status_code, await code(own)) == (422, "own_hazard")
    await as_user(db, login_as)
    first = await client.post(url)
    assert first.status_code == 200
    assert first.json()["confirmations"] == 1
    again = await client.post(url)
    assert (again.status_code, await code(again)) == (409, "already_confirmed")
    assert await db[HAZARD_CONFIRMATIONS].count_documents({}) == 1
    assert (
        await client.post(f"{URL}/{'0' * 8}-0000-4000-8000-{'0' * 12}/confirm")
    ).status_code == 404


async def test_confirm_needs_a_verified_email(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    created = await report(client)
    await login_as(await user_factory(db))
    response = await client.post(f"{URL}/{created['id']}/confirm")
    assert (response.status_code, await code(response)) == (403, "email_not_verified")


async def test_third_confirmation_extends_expiry_once(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    created = await report(client, type="sheepdog")  # 30 days, so +15 days
    url = f"{URL}/{created['id']}/confirm"
    expires = datetime.fromisoformat(created["expires_at"])
    seen = []
    for _ in range(5):
        await as_user(db, login_as)
        seen.append(datetime.fromisoformat((await client.post(url)).json()["expires_at"]))
    assert seen[0] == seen[1] == expires  # one and two confirmations: unchanged
    assert seen[2] == expires + timedelta(days=15)  # the third extends by half
    assert seen[3] == seen[4] == seen[2]  # and only once
    assert (await client.get(URL)).json()["items"][0]["confirmations"] == 5


async def test_moderation_handler_hides_and_restores(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await as_user(db, login_as, display_name="Ana Pop")
    created = await report(client)
    target = __import__("uuid").UUID(created["id"])
    handler = HANDLERS["hazard"]
    preview = await handler.preview(db, target)
    assert preview == {
        "text": "Urs văzut lângă potecă.",
        "image_url": None,
        "author": {"id": user["_id"], "display_name": "Ana Pop"},
    }
    await handler.hide(db, target)
    assert (await client.get(URL)).json() == {"items": []}
    await handler.unhide(db, target)
    assert len((await client.get(URL)).json()["items"]) == 1
    await handler.delete(db, target)
    assert await db[HAZARDS].count_documents({}) == 0
    assert await handler.preview(db, target) is None


async def test_export_and_delete(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    author = await as_user(db, login_as)
    mine = await report(client)
    other = await as_user(db, login_as)
    theirs = await report(client)
    await client.post(f"{URL}/{mine['id']}/confirm")

    exported = await export_user_data(db, other["_id"])
    assert [h["id"] for h in exported["hazards"]] == [theirs["id"]]
    assert [c["hazard_id"] for c in exported["hazard_confirmations"]] == [mine["id"]]

    await delete_user_data(db, author["_id"])
    left = [str(h["_id"]) async for h in db[HAZARDS].find({})]
    assert left == [theirs["id"]]
    assert await db[HAZARD_CONFIRMATIONS].count_documents({}) == 0
