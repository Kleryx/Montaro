"""GET /api/v1/me/sessions and DELETE /api/v1/me/sessions/{id}."""

import uuid
from datetime import timedelta

from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.auth.schema import SESSIONS

from .conftest import SESSIONS_URL, bearer, csrf, login, other_device, verified_user

AUTH_ME = "/api/v1/auth/me"


async def test_fara_sesiune_401(client: AsyncClient) -> None:
    assert (await client.get(SESSIONS_URL)).status_code == 401
    assert (await client.delete(f"{SESSIONS_URL}/{uuid.uuid4()}")).status_code == 401


async def test_lista_marcheaza_sesiunea_curenta(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await other_device(client, "Telefon/1.0")
    await login(client, **{"User-Agent": "Firefox/130"})
    response = await client.get(SESSIONS_URL)
    assert response.status_code == 200
    items = response.json()["items"]
    assert len(items) == 2
    assert set(items[0]) == {"id", "created_at", "last_seen_at", "user_agent", "current"}
    current = [item for item in items if item["current"]]
    assert len(current) == 1
    assert current[0]["user_agent"] == "Firefox/130"
    other = next(item for item in items if not item["current"])
    assert other["user_agent"] == "Telefon/1.0"
    assert other["created_at"].endswith("Z") or "+00:00" in other["created_at"]


async def test_lista_arata_doar_sesiunile_proprii_si_active(
    client: AsyncClient, db: Database
) -> None:
    mine = await verified_user(db)
    await verified_user(db, email="radu@exemplu.ro")
    await login(client, email="radu@exemplu.ro")
    client.cookies.clear()
    await login(client)
    await other_device(client)
    await other_device(client)
    # One revoked and one expired session do not show up.
    rows = await db[SESSIONS].find({"user_id": mine["_id"]}).sort("created_at", 1).to_list(None)
    await db[SESSIONS].update_one({"_id": rows[1]["_id"]}, {"$set": {"revoked_at": m.now()}})
    await db[SESSIONS].update_one(
        {"_id": rows[2]["_id"]}, {"$set": {"expires_at": m.now() - timedelta(seconds=1)}}
    )
    items = (await client.get(SESSIONS_URL)).json()["items"]
    assert [item["id"] for item in items] == [str(rows[0]["_id"])]
    assert items[0]["current"] is True


async def test_user_agent_scurtat_la_120(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client, **{"User-Agent": "A" * 190})
    item = (await client.get(SESSIONS_URL)).json()["items"][0]
    assert item["user_agent"] == "A" * 120


async def test_user_agent_lipsa_e_null(client: AsyncClient, db: Database) -> None:
    user = await verified_user(db)
    await login(client)
    await db[SESSIONS].update_one({"user_id": user["_id"]}, {"$set": {"user_agent": None}})
    assert (await client.get(SESSIONS_URL)).json()["items"][0]["user_agent"] is None


async def test_revoca_alta_sesiune(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    token = await other_device(client)
    await login(client)
    other = next(i for i in (await client.get(SESSIONS_URL)).json()["items"] if not i["current"])
    response = await client.delete(f"{SESSIONS_URL}/{other['id']}", headers=csrf(client))
    assert response.status_code == 204
    row = await db[SESSIONS].find_one({"_id": uuid.UUID(other["id"])})
    assert row is not None
    assert row["revoked_at"] is not None
    assert [i["current"] for i in (await client.get(SESSIONS_URL)).json()["items"]] == [True]
    cookies = dict(client.cookies)
    client.cookies.clear()
    assert (await client.get(AUTH_ME, headers=bearer(token))).status_code == 401
    client.cookies.update(cookies)
    assert (await client.get(AUTH_ME)).status_code == 200


async def test_sesiunea_curenta_nu_se_sterge_422(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    current = (await client.get(SESSIONS_URL)).json()["items"][0]
    response = await client.delete(f"{SESSIONS_URL}/{current['id']}", headers=csrf(client))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "cannot_revoke_current"
    assert (await client.get(AUTH_ME)).status_code == 200
    assert await db[SESSIONS].count_documents({"revoked_at": None}) == 1


async def test_sesiunea_altui_utilizator_da_404(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    stranger = await verified_user(db, email="radu@exemplu.ro")
    await login(client, email="radu@exemplu.ro")
    client.cookies.clear()
    await login(client)
    foreign = await db[SESSIONS].find_one({"user_id": stranger["_id"]})
    assert foreign is not None
    response = await client.delete(f"{SESSIONS_URL}/{foreign['_id']}", headers=csrf(client))
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
    row = await db[SESSIONS].find_one({"_id": foreign["_id"]})
    assert row is not None
    assert row["revoked_at"] is None


async def test_sesiune_inexistenta_sau_id_invalid_404(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    for value in (str(uuid.uuid4()), "nu-e-uuid"):
        response = await client.delete(f"{SESSIONS_URL}/{value}", headers=csrf(client))
        assert response.status_code == 404, value


async def test_sesiune_deja_revocata_da_404(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await other_device(client)
    await login(client)
    other = next(i for i in (await client.get(SESSIONS_URL)).json()["items"] if not i["current"])
    url = f"{SESSIONS_URL}/{other['id']}"
    assert (await client.delete(url, headers=csrf(client))).status_code == 204
    assert (await client.delete(url, headers=csrf(client))).status_code == 404
