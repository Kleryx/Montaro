"""Security headers: nosniff everywhere, no-store on `/auth/` and `/me`."""

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from montaro_api.core.security_headers import SecurityHeadersMiddleware


@pytest.fixture
async def plain_client() -> AsyncClient:
    app = FastAPI()
    app.add_middleware(SecurityHeadersMiddleware)

    @app.get("/api/v1/auth/session")
    async def session() -> dict[str, str]:
        return {}

    @app.get("/api/v1/me")
    async def me() -> dict[str, str]:
        return {}

    @app.get("/api/v1/me/settings")
    async def me_settings() -> dict[str, str]:
        return {}

    @app.get("/api/v1/mesh")
    async def mesh() -> dict[str, str]:
        return {}

    @app.get("/api/v1/trails")
    async def trails() -> dict[str, str]:
        return {}

    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


@pytest.mark.parametrize("path", ["/api/v1/auth/session", "/api/v1/me", "/api/v1/me/settings"])
async def test_account_routes_are_not_cacheable(plain_client: AsyncClient, path: str) -> None:
    response = await plain_client.get(path)
    assert response.headers["Cache-Control"] == "no-store"
    assert response.headers["X-Content-Type-Options"] == "nosniff"


@pytest.mark.parametrize("path", ["/api/v1/trails", "/api/v1/mesh", "/api/v1/nu-exista"])
async def test_other_routes_have_nosniff_but_no_cache_override(
    plain_client: AsyncClient, path: str
) -> None:
    response = await plain_client.get(path)
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert "Cache-Control" not in response.headers


async def test_app_sends_headers_on_success_and_errors(client: AsyncClient) -> None:
    ok = await client.get("/api/v1/health")
    assert ok.headers["X-Content-Type-Options"] == "nosniff"
    missing = await client.get("/api/v1/nu-exista")
    assert missing.status_code == 404
    assert missing.headers["X-Content-Type-Options"] == "nosniff"
    me = await client.get("/api/v1/me")
    assert me.headers["Cache-Control"] == "no-store"
    assert me.headers["X-Content-Type-Options"] == "nosniff"
