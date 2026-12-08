"""Public list: filters, activity, order and the 200 m rule."""

from datetime import UTC, datetime, timedelta

from factories import user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database

from .conftest import ADMIN_URL, make_alert, make_trail, payload, point

URL = "/api/v1/alerts"


async def editor(db: Database, login_as) -> None:  # type: ignore[no-untyped-def]
    await login_as(await user_factory(db), roles=["editor"])


async def test_empty(client: AsyncClient, db: Database) -> None:
    assert (await client.get(URL)).json() == {"items": []}


async def test_alert_shape(client: AsyncClient, db: Database, login_as) -> None:  # type: ignore[no-untyped-def]
    await editor(db, login_as)
    created = await make_alert(client)
    item = (await client.get(URL)).json()["items"][0]
    assert set(item) == {
        "id", "type", "severity", "title", "body", "source", "published_at", "valid_from",
        "valid_until", "geometry", "trail_ids", "area_ids", "recurrence", "active_now",
        "updated_at",
    }  # fmt: skip
    assert item["id"] == created["id"]
    assert item["recurrence"] is None
    assert item["active_now"] is True
    assert item["body"] == {"ro": "Închis din cauza căderilor de pietre.", "en": None}
    assert item["source"] == {"name": "Salvamont", "url": "https://salvamont.example/anunt"}


async def test_150_m_applies_to_the_trail_250_m_does_not(
    client: AsyncClient,
    db: Database,
    login_as,  # type: ignore[no-untyped-def]
) -> None:
    await editor(db, login_as)
    trail = await make_trail(db)
    near = await make_alert(client, geometry=point(150))
    await make_alert(client, geometry=point(250))
    items = (await client.get(URL, params={"trail_slug": trail["slug"]})).json()["items"]
    assert [i["id"] for i in items] == [near["id"]]


async def test_linked_alert_applies_even_when_far(
    client: AsyncClient,
    db: Database,
    login_as,  # type: ignore[no-untyped-def]
) -> None:
    await editor(db, login_as)
    trail = await make_trail(db)
    linked = await make_alert(client, geometry=point(5000), trail_ids=[str(trail["_id"])])
    items = (await client.get(URL, params={"trail_slug": trail["slug"]})).json()["items"]
    assert [i["id"] for i in items] == [linked["id"]]


async def test_unknown_trail_slug_is_404(client: AsyncClient, db: Database) -> None:
    response = await client.get(URL, params={"trail_slug": "nu-exista"})
    assert response.status_code == 404


async def test_bbox_filter(client: AsyncClient, db: Database, login_as) -> None:  # type: ignore[no-untyped-def]
    await editor(db, login_as)
    inside = await make_alert(client)
    await make_alert(client, geometry={"type": "Point", "coordinates": [24.0, 46.5]})
    items = (await client.get(URL, params={"bbox": "25.4,45.3,25.5,45.5"})).json()["items"]
    assert [i["id"] for i in items] == [inside["id"]]


async def test_bad_bbox(client: AsyncClient, db: Database) -> None:
    for bbox in ("1,2,3", "a,b,c,d", "25.5,45.3,25.4,45.5"):
        response = await client.get(URL, params={"bbox": bbox})
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "invalid_bbox"


async def test_expired_only_with_include_expired(
    client: AsyncClient,
    db: Database,
    login_as,  # type: ignore[no-untyped-def]
) -> None:
    await editor(db, login_as)
    now = datetime.now(UTC)
    manual = await make_alert(client)
    ended = await make_alert(
        client,
        valid_from=(now - timedelta(days=2)).isoformat(),
        valid_until=(now - timedelta(days=1)).isoformat(),
    )
    await client.post(f"{ADMIN_URL}/{manual['id']}/expire")
    assert (await client.get(URL)).json() == {"items": []}
    items = (await client.get(URL, params={"include_expired": "true"})).json()["items"]
    assert {i["id"] for i in items} == {manual["id"], ended["id"]}


async def test_future_alert_is_not_active_yet(
    client: AsyncClient,
    db: Database,
    login_as,  # type: ignore[no-untyped-def]
) -> None:
    await editor(db, login_as)
    soon = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    await make_alert(client, valid_from=soon)
    assert (await client.get(URL)).json() == {"items": []}


async def test_order_severity_then_newest(
    client: AsyncClient,
    db: Database,
    login_as,  # type: ignore[no-untyped-def]
) -> None:
    await editor(db, login_as)
    now = datetime.now(UTC)

    def at(hours: int) -> str:
        return (now - timedelta(hours=hours)).isoformat()

    info = await make_alert(client, severity="info", published_at=at(1))
    old_warning = await make_alert(client, severity="warning", published_at=at(10))
    new_warning = await make_alert(client, severity="warning", published_at=at(3))
    critical = await make_alert(client, severity="critical", published_at=at(20))
    ids = [i["id"] for i in (await client.get(URL)).json()["items"]]
    assert ids == [critical["id"], new_warning["id"], old_warning["id"], info["id"]]


def test_payload_is_valid_by_default() -> None:
    assert payload()["source"]["url"].startswith("https://")
