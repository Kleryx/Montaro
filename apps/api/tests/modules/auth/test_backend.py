"""`session_backend` (cookie or Bearer), tokens, passwords, export and delete."""

import base64
import uuid
from datetime import timedelta

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.security import load_session_backend
from montaro_api.modules.auth import crypto
from montaro_api.modules.auth.backend import AuthSessionBackend, session_backend
from montaro_api.modules.auth.delete import delete_user_data
from montaro_api.modules.auth.export import export_user_data
from montaro_api.modules.auth.schema import EMAIL_TOKENS, SESSIONS
from montaro_api.modules.auth.service import create_session

from .conftest import ME, PASSWORD, login, verified_user


def test_aplicatia_foloseste_backend_ul_modulului(app: FastAPI) -> None:
    assert load_session_backend() is session_backend
    assert isinstance(app.state.session_backend, AuthSessionBackend)


async def test_cookie_si_bearer_dau_acelasi_utilizator(client: AsyncClient, db: Database) -> None:
    user = await verified_user(db)
    token = await create_session(db, user["_id"], "test", None)
    by_bearer = await client.get(ME, headers={"Authorization": f"Bearer {token}"})
    assert by_bearer.json()["id"] == str(user["_id"])
    client.cookies.set("montaro_session", token)
    assert (await client.get(ME)).json()["id"] == str(user["_id"])


async def test_bearer_are_prioritate_fata_de_cookie(client: AsyncClient, db: Database) -> None:
    ana = await verified_user(db)
    bogdan = await verified_user(db, email="bogdan@exemplu.ro")
    client.cookies.set("montaro_session", await create_session(db, ana["_id"], None, None))
    bearer = await create_session(db, bogdan["_id"], None, None)
    response = await client.get(ME, headers={"Authorization": f"Bearer {bearer}"})
    assert response.json()["id"] == str(bogdan["_id"])


@pytest.mark.parametrize(
    "headers",
    [
        {"Authorization": "Bearer "},
        {"Authorization": "Bearer nu-exista"},
        {"Authorization": "Basic abc"},
        {"Authorization": "nu-e-schema"},
    ],
)
async def test_tokenuri_gresite_dau_401(client: AsyncClient, headers: dict[str, str]) -> None:
    assert (await client.get(ME, headers=headers)).status_code == 401


async def test_cookie_necunoscut_da_401(client: AsyncClient) -> None:
    client.cookies.set("montaro_session", "nu-exista")
    assert (await client.get(ME)).status_code == 401


async def test_sesiune_revocata_da_401(client: AsyncClient, db: Database) -> None:
    user = await verified_user(db)
    token = await create_session(db, user["_id"], None, None)
    await db[SESSIONS].update_many({}, {"$set": {"revoked_at": m.now()}})
    assert (await client.get(ME, headers={"Authorization": f"Bearer {token}"})).status_code == 401


async def test_validatorul_sesiunii(db: Database) -> None:
    from pymongo.errors import WriteError

    user = await verified_user(db)
    await create_session(db, user["_id"], "x", None)
    row = await db[SESSIONS].find_one({})
    assert row is not None
    with pytest.raises(WriteError):
        await db[SESSIONS].insert_one(
            {
                **row,
                "_id": uuid.uuid4(),
                "user_agent": "x" * 201,
                "token_hash": b"\x00" * 32,
            }
        )


async def test_tokenul_de_sesiune_e_unic_in_baza(db: Database) -> None:
    from pymongo.errors import DuplicateKeyError

    user = await verified_user(db)
    await create_session(db, user["_id"], None, None)
    row = await db[SESSIONS].find_one({})
    assert row is not None
    with pytest.raises(DuplicateKeyError):
        await db[SESSIONS].insert_one({**row, "_id": uuid.uuid4()})


# --- crypto ----------------------------------------------------------------------------------


def test_tokenul_are_32_de_octeti_base64url() -> None:
    tokens = {crypto.new_token() for _ in range(50)}
    assert len(tokens) == 50
    for token in tokens:
        assert "=" not in token
        assert len(base64.urlsafe_b64decode(token + "=")) == 32


def test_hash_ul_tokenului_e_sha256() -> None:
    assert len(crypto.token_hash("abc")) == 32
    assert crypto.token_hash("abc") == crypto.token_hash("abc")
    assert crypto.token_hash("abc") != crypto.token_hash("abd")


def test_parolele_sunt_argon2id_cu_parametrii_ceruti() -> None:
    hashed = crypto.hash_password(PASSWORD)
    assert hashed.startswith("$argon2id$")
    assert "m=65536,t=3,p=2" in hashed
    assert crypto.verify_password(hashed, PASSWORD)
    assert not crypto.verify_password(hashed, PASSWORD + "x")
    assert not crypto.verify_password(None, PASSWORD)
    assert not crypto.verify_password("nu-e-hash", PASSWORD)


def test_lista_de_parole_comune() -> None:
    common = crypto.common_passwords()
    assert len(common) >= 9_900
    assert "password" in common
    header = crypto.COMMON_PASSWORDS_FILE.read_text(encoding="utf-8").splitlines()[:4]
    assert any("MIT" in line for line in header)  # license and source are named in the file
    assert any("SecLists" in line for line in header)


@pytest.mark.parametrize(
    ("password", "weak"),
    [
        ("scurta", True),
        ("a" * 9, True),
        ("a" * 10, False),
        ("a" * 128, False),
        ("a" * 129, True),
        ("1234567890", True),
        ("Password", True),
        (PASSWORD, False),
    ],
)
def test_parola_slaba(password: str, weak: bool) -> None:
    assert crypto.is_weak_password(password) is weak


# --- export and delete -----------------------------------------------------------------------


async def test_exportul_nu_contine_parola(client: AsyncClient, db: Database) -> None:
    user = await verified_user(db)
    await login(client, **{"User-Agent": "Test/1.0"})
    data = await export_user_data(db, user["_id"])
    assert data["profile"]["email"] == "ana@exemplu.ro"
    assert data["profile"]["display_name"] == "Ana Pop"
    assert "password_hash" not in data["profile"]
    assert "email_lower" not in data["profile"]
    assert PASSWORD not in str(data)
    assert len(data["sessions"]) == 1
    session = data["sessions"][0]
    assert session["user_agent"] == "Test/1.0"
    assert set(session) == {
        "created_at", "last_seen_at", "expires_at", "revoked_at", "user_agent", "ip_prefix"
    }  # fmt: skip
    assert "token" not in str(session)
    assert isinstance(session["created_at"], str)


async def test_stergerea_curata_sesiunile_si_tokenurile(db: Database) -> None:
    ana = await verified_user(db)
    bogdan = await verified_user(db, email="bogdan@exemplu.ro")
    for user in (ana, bogdan):
        await create_session(db, user["_id"], None, None)
        await db[EMAIL_TOKENS].insert_one(
            {
                "_id": user["_id"],
                "user_id": user["_id"],
                "purpose": "verify_email",
                "token_hash": crypto.token_hash(str(user["_id"])),
                "new_email": None,
                "expires_at": m.now() + timedelta(hours=1),
                "used_at": None,
            }
        )
    await delete_user_data(db, ana["_id"])
    assert await db[SESSIONS].count_documents({"user_id": ana["_id"]}) == 0
    assert await db[EMAIL_TOKENS].count_documents({"user_id": ana["_id"]}) == 0
    assert await db[SESSIONS].count_documents({"user_id": bogdan["_id"]}) == 1
    assert await db[EMAIL_TOKENS].count_documents({"user_id": bogdan["_id"]}) == 1
