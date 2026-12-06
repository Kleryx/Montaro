"""401, 403 forbidden, roles with scopes and CSRF."""

import uuid
from collections.abc import Awaitable, Callable
from typing import Annotated, Any

import pytest
from factories import area_factory, user_factory
from fastapi import APIRouter, Depends, FastAPI
from httpx import AsyncClient
from montaro_api.core.security import (
    CurrentUser,
    NullSessionBackend,
    get_current_user,
    load_session_backend,
    require_roles,
)
from montaro_api.main import include_api_router
from sqlalchemy.ext.asyncio import AsyncSession

SCOPED_AREA = uuid.UUID("11111111-1111-1111-1111-111111111111")

router = APIRouter(prefix="/test-security")


@router.get("/me")
async def me(user: Annotated[CurrentUser, Depends(get_current_user)]) -> dict[str, str]:
    return {"id": str(user.id)}


@router.get("/admin")
async def admin(user: Annotated[CurrentUser, Depends(require_roles("admin"))]) -> dict[str, str]:
    return {"ok": "admin"}


@router.get("/park")
async def park(
    user: Annotated[CurrentUser, Depends(require_roles("park_admin", scope=("area", SCOPED_AREA)))],
) -> dict[str, str]:
    return {"ok": "park"}


@router.post("/write")
async def write() -> dict[str, str]:
    return {"ok": "written"}


@pytest.fixture(autouse=True)
def _routes(app: FastAPI) -> None:
    include_api_router(app, router)


LoginAs = Callable[..., Awaitable[CurrentUser]]


def test_default_backend_is_anonymous() -> None:
    assert isinstance(load_session_backend(), NullSessionBackend)


async def test_anonymous_gets_401(client: AsyncClient) -> None:
    response = await client.get("/api/v1/test-security/me")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


async def test_logged_in_user(
    client: AsyncClient, db_session: AsyncSession, login_as: LoginAs
) -> None:
    user = await user_factory(db_session)
    await login_as(user)
    assert (await client.get("/api/v1/test-security/me")).json() == {"id": str(user.id)}


async def test_missing_role_gets_403(
    client: AsyncClient, db_session: AsyncSession, login_as: LoginAs
) -> None:
    await login_as(await user_factory(db_session), roles=["moderator"])
    response = await client.get("/api/v1/test-security/admin")
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden"


async def test_global_role_allowed(
    client: AsyncClient, db_session: AsyncSession, login_as: LoginAs
) -> None:
    await login_as(await user_factory(db_session), roles=["admin"])
    assert (await client.get("/api/v1/test-security/admin")).status_code == 200


@pytest.mark.parametrize(
    ("role", "status"),
    [
        (("park_admin", "area", SCOPED_AREA), 200),
        (("park_admin", "area", uuid.UUID("22222222-2222-2222-2222-222222222222")), 403),
        ("park_admin", 200),
    ],
)
async def test_scoped_roles(
    client: AsyncClient, db_session: AsyncSession, login_as: LoginAs, role: Any, status: int
) -> None:
    await area_factory(db_session)
    await login_as(await user_factory(db_session), roles=[role])
    assert (await client.get("/api/v1/test-security/park")).status_code == status


async def test_csrf_required_with_session_cookie(client: AsyncClient) -> None:
    client.cookies.set("montaro_session", "s")
    client.cookies.set("montaro_csrf", "token-1")
    missing = await client.post("/api/v1/test-security/write")
    assert missing.status_code == 403
    assert missing.json()["error"]["code"] == "csrf_failed"
    wrong = await client.post("/api/v1/test-security/write", headers={"X-CSRF-Token": "nope"})
    assert wrong.json()["error"]["code"] == "csrf_failed"
    ok = await client.post("/api/v1/test-security/write", headers={"X-CSRF-Token": "token-1"})
    assert ok.status_code == 200


async def test_csrf_not_needed_without_session_cookie(client: AsyncClient) -> None:
    assert (await client.post("/api/v1/test-security/write")).status_code == 200
