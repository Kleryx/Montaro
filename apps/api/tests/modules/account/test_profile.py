"""PATCH /api/v1/me: name and language."""

from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database

from .conftest import ME, csrf, login, verified_user


async def test_fara_sesiune_401(client: AsyncClient) -> None:
    response = await client.patch(ME, json={"display_name": "Maria"})
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


async def test_schimba_numele_si_limba(client: AsyncClient, db: Database) -> None:
    user = await verified_user(db)
    await login(client)
    response = await client.patch(
        ME, json={"display_name": "  Maria Ionescu ", "locale": "en"}, headers=csrf(client)
    )
    assert response.status_code == 200
    body = response.json()
    assert body["display_name"] == "Maria Ionescu"
    assert body["locale"] == "en"
    assert body["id"] == str(user["_id"])
    row = await db[m.USERS].find_one({"_id": user["_id"]})
    assert row is not None
    assert row["display_name"] == "Maria Ionescu"
    assert row["locale"] == "en"
    assert row["updated_at"] >= user["updated_at"]


async def test_doar_campurile_trimise_se_schimba(client: AsyncClient, db: Database) -> None:
    await verified_user(db, locale="ro", display_name="Ana Pop")
    await login(client)
    body = (await client.patch(ME, json={"locale": "en"}, headers=csrf(client))).json()
    assert body["locale"] == "en"
    assert body["display_name"] == "Ana Pop"
    body = (await client.patch(ME, json={"display_name": "Ioana"}, headers=csrf(client))).json()
    assert body["locale"] == "en"
    assert body["display_name"] == "Ioana"


async def test_corp_gol_nu_schimba_nimic(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    response = await client.patch(ME, json={}, headers=csrf(client))
    assert response.status_code == 200
    assert response.json()["display_name"] == "Ana Pop"


async def test_nume_prea_scurt_prea_lung_sau_gol_422(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    for name in ("A", " A ", "   ", "x" * 51, None):
        response = await client.patch(ME, json={"display_name": name}, headers=csrf(client))
        assert response.status_code == 422, name
    assert (await client.get("/api/v1/auth/me")).json()["display_name"] == "Ana Pop"


async def test_limba_necunoscuta_422(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    for locale in ("fr", "RO", "", None):
        response = await client.patch(ME, json={"locale": locale}, headers=csrf(client))
        assert response.status_code == 422, locale


async def test_campuri_necunoscute_422(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    response = await client.patch(ME, json={"email": "alta@exemplu.ro"}, headers=csrf(client))
    assert response.status_code == 422
    row = await db[m.USERS].find_one({})
    assert row is not None
    assert row["email"] == "ana@exemplu.ro"


async def test_cere_csrf_pe_cookie(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    response = await client.patch(ME, json={"locale": "en"})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "csrf_failed"


async def test_raspunsul_nu_contine_secrete(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    body = (await client.patch(ME, json={"locale": "en"}, headers=csrf(client))).json()
    assert "password" not in str(body)
    assert set(body) == {
        "id", "email", "email_verified", "display_name", "locale", "roles", "created_at",
        "deletion_scheduled_at", "totp_enabled",
    }  # fmt: skip
