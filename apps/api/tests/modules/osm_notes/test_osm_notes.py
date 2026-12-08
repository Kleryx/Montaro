"""OpenStreetMap notes: the request to OSM, personal data, limits, errors, export and delete."""

import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
import respx
from factories import trail_factory, user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.modules.osm_notes import service
from montaro_api.modules.osm_notes.delete import delete_user_data
from montaro_api.modules.osm_notes.export import export_user_data
from montaro_api.modules.osm_notes.schema import OSM_NOTES
from montaro_api.modules.osm_notes.settings import get_osm_notes_settings

LoginAs = Any
URL = "/api/v1/osm-notes"
OSM_NOTES_URL = "https://api.openstreetmap.org/api/0.6/notes"
TEXT = "Poteca de la cabană spre Caraiman lipsește de pe hartă, după pârâu."


def osm_answer(note_id: int = 4242) -> httpx.Response:
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?><osm version="0.6" generator="OpenStreetMap server">'
        f'<note lon="25.4567000" lat="45.4458000"><id>{note_id}</id>'
        f"<url>https://api.openstreetmap.org/api/0.6/notes/{note_id}</url>"
        "<status>open</status></note></osm>"
    )
    return httpx.Response(200, content=xml.encode(), headers={"Content-Type": "application/xml"})


def body(**overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {"lon": 25.4567, "lat": 45.4458, "text": TEXT, "trail_slug": None}
    out: dict[str, Any] = {**base, **overrides}
    return out


def error(response: Any) -> tuple[int, str]:
    return response.status_code, str(response.json()["error"]["code"])


async def as_user(db: Database, login_as: LoginAs, **fields: Any) -> Document:
    values: dict[str, Any] = {"email_verified_at": datetime.now(UTC), **fields}
    user = await user_factory(db, **values)
    await login_as(user)
    return user


@pytest.fixture(autouse=True)
def settings_cache() -> Iterator[None]:
    get_osm_notes_settings.cache_clear()
    yield
    get_osm_notes_settings.cache_clear()


@respx.mock
async def test_request_to_osm_has_the_text_and_coordinates(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as, display_name="Ana Pop", email="ana.pop@exemplu.ro")
    route = respx.post(OSM_NOTES_URL).mock(return_value=osm_answer(4242))
    response = await client.post(URL, json=body())
    assert response.status_code == 201, response.text
    assert response.json() == {"note_id": 4242, "url": "https://www.openstreetmap.org/note/4242"}

    assert route.call_count == 1
    request = route.calls.last.request
    sent = httpx.QueryParams(request.content.decode())
    assert sent["text"] == f"[Montaro] {TEXT}"
    assert sent["lat"] == "45.4458000"
    assert sent["lon"] == "25.4567000"
    assert request.headers["User-Agent"].startswith("Montaro/")
    # Anonymous: no credentials, and nothing about the user.
    assert "authorization" not in request.headers
    assert "cookie" not in request.headers
    assert "Ana" not in request.content.decode()
    assert "ana.pop" not in request.content.decode()


@respx.mock
async def test_the_text_is_trimmed_and_carries_the_link_of_the_trail(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db, osm_id=1234567)
    await as_user(db, login_as)
    route = respx.post(OSM_NOTES_URL).mock(return_value=osm_answer())
    response = await client.post(URL, json=body(text=f"   {TEXT}  \n", trail_slug=trail["slug"]))
    assert response.status_code == 201, response.text
    sent = httpx.QueryParams(route.calls.last.request.content.decode())
    assert sent["text"] == f"[Montaro] {TEXT}\n\nhttps://www.openstreetmap.org/relation/1234567"


@respx.mock
async def test_a_trail_that_does_not_exist_sends_nothing(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    route = respx.post(OSM_NOTES_URL).mock(return_value=osm_answer())
    response = await client.post(URL, json=body(trail_slug="nu-exista"))
    assert error(response) == (404, "not_found")
    assert route.call_count == 0
    assert await db[OSM_NOTES].count_documents({}) == 0


@respx.mock
@pytest.mark.parametrize(
    "text",
    [
        "Scrieți-mi la ana.pop@exemplu.ro dacă poteca lipsește.",
        "Poteca lipsește, sunați la 0722 123 456 pentru detalii.",
        "Poteca lipsește, sunați la +40 722.123.456 pentru detalii.",
        "Poteca lipsește, număr: 0722-123-456, după pârâu.",
        "Poteca lipsește, număr: (0722) 123456, după pârâu.",
        "Poteca lipsește, număr: 40722123456, după pârâu.",
    ],
)
async def test_personal_data_is_rejected(
    client: AsyncClient, db: Database, login_as: LoginAs, text: str
) -> None:
    await as_user(db, login_as)
    route = respx.post(OSM_NOTES_URL).mock(return_value=osm_answer())
    response = await client.post(URL, json=body(text=text))
    assert error(response) == (422, "personal_data_not_allowed")
    assert route.call_count == 0
    assert await db[OSM_NOTES].count_documents({}) == 0


@pytest.mark.parametrize(
    "text",
    [
        TEXT,
        "Marcajul banda roșie lipsește între cota 1250 m și cota 1890 m, la 2 km de cabană.",
        "Podul peste pârâu e rupt; coordonate aproximative 45.4458, 25.4567 (sus de cabană).",
        "Indicatorul spune 3 ore, dar durează 1h 30min pe un traseu de 4.5 km până la lac.",
    ],
)
def test_ordinary_text_is_not_personal_data(text: str) -> None:
    assert service.contains_personal_data(text) is False


@respx.mock
@pytest.mark.parametrize(
    "overrides",
    [
        {"text": "Prea scurt."},
        {"text": "x" * 1001},
        {"text": " " * 40},
        {"lat": 91},
        {"lon": -181},
        {"lat": "nu-e-număr"},
        {"extra": True},
    ],
)
async def test_invalid_input_is_a_validation_error(
    client: AsyncClient, db: Database, login_as: LoginAs, overrides: dict[str, Any]
) -> None:
    await as_user(db, login_as)
    route = respx.post(OSM_NOTES_URL).mock(return_value=osm_answer())
    response = await client.post(URL, json=body(**overrides))
    assert error(response) == (422, "validation_error")
    assert route.call_count == 0


@respx.mock
async def test_text_limits_are_inclusive(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    respx.post(OSM_NOTES_URL).mock(return_value=osm_answer())
    assert (await client.post(URL, json=body(text="a" * 20))).status_code == 201
    assert (await client.post(URL, json=body(text="b" * 1000))).status_code == 201


@respx.mock
async def test_login_and_a_verified_email_are_required(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    route = respx.post(OSM_NOTES_URL).mock(return_value=osm_answer())
    assert error(await client.post(URL, json=body())) == (401, "unauthorized")
    await as_user(db, login_as, email_verified_at=None)
    assert error(await client.post(URL, json=body())) == (403, "email_not_verified")
    assert route.call_count == 0


@respx.mock
async def test_three_notes_a_day(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    user = await as_user(db, login_as)
    route = respx.post(OSM_NOTES_URL).mock(return_value=osm_answer())
    for _ in range(3):
        assert (await client.post(URL, json=body())).status_code == 201
    response = await client.post(URL, json=body())
    assert error(response) == (429, "rate_limited")
    assert int(response.headers["Retry-After"]) > 0
    assert route.call_count == 3
    # Notes older than a day no longer count.
    await db[OSM_NOTES].update_many(
        {"user_id": user["_id"]},
        {"$set": {"created_at": datetime.now(UTC) - timedelta(days=1, minutes=1)}},
    )
    assert (await client.post(URL, json=body())).status_code == 201
    # The limit is per user.
    await as_user(db, login_as)
    assert (await client.post(URL, json=body())).status_code == 201


@respx.mock
@pytest.mark.parametrize(
    "answer",
    [
        httpx.Response(500),
        httpx.Response(429, text="Too Many Requests"),
        httpx.Response(509),
        httpx.Response(200, content=b"<html>not a note</html>"),
        httpx.Response(200, content=b"no xml at all"),
        httpx.Response(200, content=b"<osm><note><id>abc</id></note></osm>"),
        httpx.ConnectError("boom"),
        httpx.ReadTimeout("slow"),
    ],
)
async def test_an_osm_error_is_a_502_and_does_not_use_up_the_limit(
    client: AsyncClient, db: Database, login_as: LoginAs, answer: Any
) -> None:
    await as_user(db, login_as)
    respx.post(OSM_NOTES_URL).mock(
        side_effect=answer if isinstance(answer, Exception) else None,
        return_value=None if isinstance(answer, Exception) else answer,
    )
    response = await client.post(URL, json=body())
    assert error(response) == (502, "provider_unavailable")
    assert await db[OSM_NOTES].count_documents({}) == 0


@respx.mock
async def test_turned_off_is_503_provider_not_configured(
    client: AsyncClient, db: Database, login_as: LoginAs, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("MONTARO_OSM_NOTES_ENABLED", "false")
    await as_user(db, login_as)
    route = respx.post(OSM_NOTES_URL).mock(return_value=osm_answer())
    assert error(await client.post(URL, json=body())) == (503, "provider_not_configured")
    assert route.call_count == 0


async def test_export_and_delete(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    mine = await as_user(db, login_as)
    with respx.mock:
        respx.post(OSM_NOTES_URL).mock(return_value=osm_answer(77))
        assert (await client.post(URL, json=body())).status_code == 201
    other = await user_factory(db)
    await db[OSM_NOTES].insert_many(
        [
            {
                "_id": uuid.uuid4(),
                "user_id": other["_id"],
                "note_id": 5,
                "created_at": datetime.now(UTC),
            },
            # A reservation whose request to OSM never finished is not exported.
            {
                "_id": uuid.uuid4(),
                "user_id": mine["_id"],
                "note_id": None,
                "created_at": datetime.now(UTC),
            },
        ]
    )

    exported = await export_user_data(db, mine["_id"])
    assert [n["note_id"] for n in exported["osm_notes"]] == [77]
    assert exported["osm_notes"][0]["url"] == "https://www.openstreetmap.org/note/77"
    assert exported["osm_notes"][0]["created_at"].endswith("Z")
    # No text and no position are kept.
    assert set(exported["osm_notes"][0]) == {"note_id", "url", "created_at"}
    stored = await db[OSM_NOTES].find_one({"note_id": 77})
    assert stored is not None
    assert set(stored) == {"_id", "user_id", "note_id", "created_at"}

    await delete_user_data(db, mine["_id"])
    assert [r["note_id"] async for r in db[OSM_NOTES].find({})] == [5]
