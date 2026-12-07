"""Logout, revoked and expired sessions, /me and the CSRF check."""

from datetime import timedelta

from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.auth.schema import SESSIONS

from .conftest import LOGIN, LOGOUT, ME, login, verified_user


def csrf(client: AsyncClient) -> dict[str, str]:
    return {"X-CSRF-Token": client.cookies["montaro_csrf"]}


async def test_me_fara_sesiune(client: AsyncClient) -> None:
    response = await client.get(ME)
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


async def test_me(client: AsyncClient, db: Database) -> None:
    user = await verified_user(db)
    await db[m.USER_ROLES].insert_many(
        [
            m.new_document(m.USER_ROLES, user_id=user["_id"], role="editor"),
            m.new_document(
                m.USER_ROLES,
                user_id=user["_id"],
                role="park_admin",
                scope_type="area",
                scope_id=user["_id"],
            ),
        ]
    )
    await login(client)
    body = (await client.get(ME)).json()
    assert body["id"] == str(user["_id"])
    assert body["roles"] == [
        {"role": "editor", "scope": None},
        {"role": "park_admin", "scope": {"type": "area", "id": str(user["_id"])}},
    ]
    assert set(body) == {
        "id", "email", "email_verified", "display_name", "locale", "roles", "created_at",
        "deletion_scheduled_at", "totp_enabled",
    }  # fmt: skip
    assert "password" not in str(body)


async def test_logout_revoca_sesiunea(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    token = client.cookies["montaro_session"]
    response = await client.post(LOGOUT, headers=csrf(client))
    assert response.status_code == 204
    row = await db[SESSIONS].find_one({})
    assert row is not None
    assert row["revoked_at"] is not None
    # The old token no longer works, even sent by hand.
    client.cookies.clear()
    assert (await client.get(ME, headers={"Authorization": f"Bearer {token}"})).status_code == 401


async def test_logout_sterge_cookie_urile(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    response = await client.post(LOGOUT, headers=csrf(client))
    cookies = " ".join(response.headers.get_list("set-cookie"))
    assert "montaro_session=" in cookies
    assert "montaro_csrf=" in cookies
    assert "max-age=0" in cookies.lower()


async def test_logout_fara_sesiune_da_204(client: AsyncClient) -> None:
    assert (await client.post(LOGOUT)).status_code == 204


async def test_logout_mobil(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    token = (await login(client, **{"X-Client": "mobile"})).json()["token"]
    headers = {"Authorization": f"Bearer {token}"}
    assert (await client.post(LOGOUT, headers=headers)).status_code == 204
    assert (await client.get(ME, headers=headers)).status_code == 401


async def test_sesiune_expirata(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    await db[SESSIONS].update_many({}, {"$set": {"expires_at": m.now() - timedelta(seconds=1)}})
    assert (await client.get(ME)).status_code == 401


async def test_sesiunea_expira_dupa_30_de_zile_fara_folosire(
    client: AsyncClient, db: Database
) -> None:
    await verified_user(db)
    await login(client)
    old = m.now() - timedelta(days=31)
    await db[SESSIONS].update_many(
        {},
        {"$set": {"created_at": old, "last_seen_at": old, "expires_at": old + timedelta(days=30)}},
    )
    assert (await client.get(ME)).status_code == 401


async def test_folosirea_prelungeste_sesiunea(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    old = m.now() - timedelta(days=20)
    await db[SESSIONS].update_many(
        {}, {"$set": {"last_seen_at": old, "expires_at": old + timedelta(days=30)}}
    )
    assert (await client.get(ME)).status_code == 200
    row = await db[SESSIONS].find_one({})
    assert row is not None
    assert row["last_seen_at"] > m.now() - timedelta(minutes=1)
    assert row["expires_at"] - m.now() > timedelta(days=29)


async def test_last_seen_se_actualizeaza_cel_mult_la_5_minute(
    client: AsyncClient, db: Database
) -> None:
    await verified_user(db)
    await login(client)
    recent = m.now() - timedelta(minutes=2)
    await db[SESSIONS].update_many({}, {"$set": {"last_seen_at": recent}})
    await client.get(ME)
    row = await db[SESSIONS].find_one({})
    assert row is not None
    assert row["last_seen_at"] == recent.replace(microsecond=recent.microsecond // 1000 * 1000)
    older = m.now() - timedelta(minutes=6)
    await db[SESSIONS].update_many({}, {"$set": {"last_seen_at": older}})
    await client.get(ME)
    row = await db[SESSIONS].find_one({})
    assert row is not None
    assert row["last_seen_at"] > older + timedelta(minutes=5)


async def test_csrf_lipsa_pe_cerere_cu_cookie(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    response = await client.post(LOGOUT)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "csrf_failed"
    wrong = await client.post(LOGOUT, headers={"X-CSRF-Token": "altceva"})
    assert wrong.status_code == 403
    assert (await client.get(ME)).status_code == 200  # still logged in


async def test_cererile_cu_bearer_nu_cer_csrf(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    token = (await login(client, **{"X-Client": "mobile"})).json()["token"]
    response = await client.post(LOGOUT, headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 204


async def test_utilizator_suspendat_in_timpul_sesiunii(client: AsyncClient, db: Database) -> None:
    user = await verified_user(db)
    await login(client)
    until = m.now() + timedelta(days=1)
    await db[m.USERS].update_one({"_id": user["_id"]}, {"$set": {"banned_until": until}})
    response = await client.get(ME)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "account_banned"
    assert "until" in response.json()["error"]["details"]


async def test_cont_sters_in_timpul_sesiunii(client: AsyncClient, db: Database) -> None:
    user = await verified_user(db)
    await login(client)
    await db[m.USERS].update_one({"_id": user["_id"]}, {"$set": {"deleted_at": m.now()}})
    assert (await client.get(ME)).status_code == 401


async def test_doua_sesiuni_independente(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    first = (
        await client.post(
            LOGIN,
            json={"email": "ana@exemplu.ro", "password": "oare-cum-merge-vremea-9"},
            headers={"X-Client": "mobile"},
        )
    ).json()["token"]
    second = (await login(client, **{"X-Client": "mobile"})).json()["token"]
    assert first != second
    await client.post(LOGOUT, headers={"Authorization": f"Bearer {first}"})
    assert (await client.get(ME, headers={"Authorization": f"Bearer {second}"})).status_code == 200
