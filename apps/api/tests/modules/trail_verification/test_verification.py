"""Trail verification: roles, validation, the public badge data, `stale` and the audit log."""

from datetime import timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from tests.factories import trail_factory, user_factory

LoginAs = Any
OTHER_GEOM = {"type": "MultiLineString", "coordinates": [[[25.46, 45.40], [25.47, 45.43]]]}
TODAY = m.now().date()


def admin_url(slug: str) -> str:
    return f"/api/v1/admin/trails/{slug}/verification"


def public_url(slug: str) -> str:
    return f"/api/v1/trails/{slug}/verification"


def body(**overrides: Any) -> dict[str, Any]:
    return {"method": "field", "verified_at": TODAY.isoformat(), **overrides}


async def as_editor(db: Database, login_as: LoginAs, role: str = "editor") -> Any:
    user = await user_factory(db)
    await login_as(user, roles=[role])
    return user


async def code(response: Any) -> str:
    return str(response.json()["error"]["code"])


async def test_roles(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    trail = await trail_factory(db)
    url = admin_url(trail["slug"])
    assert (await client.put(url, json=body())).status_code == 401
    await login_as(await user_factory(db))
    for response in (
        await client.put(url, json=body()),
        await client.delete(url),
        await client.get(url),
        await client.get("/api/v1/admin/trail-verifications"),
    ):
        assert (response.status_code, await code(response)) == (403, "forbidden")
    assert await db["trail_verifications"].count_documents({}) == 0


@pytest.mark.parametrize("role", ["editor", "admin"])
async def test_editors_and_admins_set_and_read(
    client: AsyncClient, db: Database, login_as: LoginAs, role: str
) -> None:
    trail = await trail_factory(db)
    user = await as_editor(db, login_as, role)
    day = (TODAY - timedelta(days=3)).isoformat()
    response = await client.put(admin_url(trail["slug"]), json=body(verified_at=day, note="  Ok  "))
    assert response.status_code == 200, response.text
    assert response.json() == {
        "verified_at": day,
        "method": "field",
        "source_url": None,
        "stale": False,
        "note": "Ok",
        "verified_by": str(user["_id"]),
    }
    public = await client.get(public_url(trail["slug"]))
    assert public.status_code == 200
    assert public.json() == {
        "verified_at": day,
        "method": "field",
        "source_url": None,
        "stale": False,
    }


async def test_public_read_needs_no_login_and_404_without_verification(
    client: AsyncClient, db: Database
) -> None:
    trail = await trail_factory(db)
    response = await client.get(public_url(trail["slug"]))
    assert (response.status_code, await code(response)) == (404, "verification_not_found")
    missing = await client.get(public_url("nu-exista"))
    assert (missing.status_code, await code(missing)) == (404, "not_found")


async def test_official_source_requires_source_url(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    await as_editor(db, login_as)
    url = admin_url(trail["slug"])
    for payload in (
        body(method="official_source"),
        body(method="official_source", source_url=None),
        body(method="official_source", source_url="   "),
    ):
        response = await client.put(url, json=payload)
        assert (response.status_code, await code(response)) == (422, "validation_error")
    assert await db["trail_verifications"].count_documents({}) == 0
    ok = await client.put(
        url, json=body(method="official_source", source_url="https://www.salvamont.ro/trasee")
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["source_url"] == "https://www.salvamont.ro/trasee"
    assert ok.json()["method"] == "official_source"


@pytest.mark.parametrize(
    "payload",
    [
        body(method="satellite"),
        body(note="x" * 501),
        body(verified_at=(TODAY + timedelta(days=1)).isoformat()),
        body(verified_at="ieri"),
        body(source_url="http://exemplu.ro/trasee"),
        body(source_url="javascript:alert(1)"),
        {"method": "field"},
    ],
)
async def test_invalid_input_is_422(
    client: AsyncClient, db: Database, login_as: LoginAs, payload: dict[str, Any]
) -> None:
    trail = await trail_factory(db)
    await as_editor(db, login_as)
    response = await client.put(admin_url(trail["slug"]), json=payload)
    assert (response.status_code, await code(response)) == (422, "validation_error")


async def test_limits_are_accepted(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    trail = await trail_factory(db)
    await as_editor(db, login_as)
    response = await client.put(admin_url(trail["slug"]), json=body(note="x" * 500))
    assert response.status_code == 200, response.text


async def test_stale_after_the_geometry_changes(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    await as_editor(db, login_as)
    await client.put(admin_url(trail["slug"]), json=body())
    assert (await client.get(public_url(trail["slug"]))).json()["stale"] is False

    await db[m.TRAILS].update_one({"_id": trail["_id"]}, {"$set": {"geom": OTHER_GEOM}})
    assert (await client.get(public_url(trail["slug"]))).json()["stale"] is True
    assert (await client.get(admin_url(trail["slug"]))).json()["stale"] is True

    # Verifying again records the new geometry.
    await client.put(admin_url(trail["slug"]), json=body())
    assert (await client.get(public_url(trail["slug"]))).json()["stale"] is False


async def test_put_replaces_the_previous_verification(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    await as_editor(db, login_as)
    await client.put(admin_url(trail["slug"]), json=body(note="prima"))
    await client.put(
        admin_url(trail["slug"]),
        json=body(method="official_source", source_url="https://exemplu.ro/a", note=None),
    )
    assert await db["trail_verifications"].count_documents({}) == 1
    current = (await client.get(public_url(trail["slug"]))).json()
    assert (current["method"], current["source_url"]) == ("official_source", "https://exemplu.ro/a")


async def test_delete(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    trail = await trail_factory(db)
    await as_editor(db, login_as)
    url = admin_url(trail["slug"])
    missing = await client.delete(url)
    assert (missing.status_code, await code(missing)) == (404, "verification_not_found")
    await client.put(url, json=body())
    assert (await client.delete(url)).status_code == 204
    assert (await client.get(public_url(trail["slug"]))).status_code == 404
    assert await db["trail_verifications"].count_documents({}) == 0


async def test_unknown_trail_is_404(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_editor(db, login_as)
    response = await client.put(admin_url("nu-exista"), json=body())
    assert (response.status_code, await code(response)) == (404, "not_found")


async def test_actions_are_audited(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    trail = await trail_factory(db)
    user = await as_editor(db, login_as)
    url = admin_url(trail["slug"])
    await client.put(url, json=body(note="prima"))
    await client.put(url, json=body(note="a doua"))
    await client.delete(url)
    entries = await db[m.AUDIT_LOG].find({"target_type": "trail"}).sort("created_at", 1).to_list(10)
    assert [e["action"] for e in entries] == [
        "trail_verification.set",
        "trail_verification.set",
        "trail_verification.delete",
    ]
    assert all(
        e["actor_id"] == user["_id"] and e["target_id"] == str(trail["_id"]) for e in entries
    )
    assert entries[0]["before"] is None and entries[0]["after"]["note"] == "prima"
    assert entries[1]["before"]["note"] == "prima" and entries[1]["after"]["note"] == "a doua"
    assert entries[2]["before"]["note"] == "a doua" and entries[2]["after"] is None


async def test_list_of_verified_trails_with_stale_and_paging(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    trails = [await trail_factory(db, name=f"Traseu {i}") for i in range(3)]
    for i, trail in enumerate(trails):
        day = (TODAY - timedelta(days=i)).isoformat()
        await client.put(admin_url(trail["slug"]), json=body(verified_at=day))
    await db[m.TRAILS].update_one({"_id": trails[1]["_id"]}, {"$set": {"geom": OTHER_GEOM}})

    first = await client.get("/api/v1/admin/trail-verifications", params={"limit": 2})
    assert first.status_code == 200, first.text
    page = first.json()
    assert [i["name"] for i in page["items"]] == ["Traseu 0", "Traseu 1"]
    assert [i["stale"] for i in page["items"]] == [False, True]
    assert page["items"][0]["slug"] == trails[0]["slug"]
    assert page["next_cursor"] is not None

    second = await client.get(
        "/api/v1/admin/trail-verifications", params={"limit": 2, "cursor": page["next_cursor"]}
    )
    rest = second.json()
    assert [i["name"] for i in rest["items"]] == ["Traseu 2"]
    assert rest["next_cursor"] is None

    bad = await client.get("/api/v1/admin/trail-verifications", params={"cursor": "x"})
    assert (bad.status_code, await code(bad)) == (422, "validation_error")
