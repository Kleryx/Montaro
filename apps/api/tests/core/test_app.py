"""Application factory, OpenAPI and router auto-discovery."""

import sys
import textwrap
from collections.abc import Iterator
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from montaro_api.main import create_app


@pytest.fixture
def fake_modules(tmp_path: Path) -> Iterator[str]:
    """A temporary modules package: `alpha` and `beta` with routers, `gamma` without."""
    package = tmp_path / "fake_modules_pkg"
    for name in ("alpha", "beta", "gamma"):
        (package / name).mkdir(parents=True)
        (package / name / "__init__.py").write_text("")
    (package / "__init__.py").write_text("")
    for name in ("alpha", "beta"):
        (package / name / "router.py").write_text(
            textwrap.dedent(
                f"""
                from fastapi import APIRouter

                router = APIRouter(prefix="/{name}")


                @router.get("/ping")
                async def ping() -> dict[str, str]:
                    return {{"module": "{name}"}}
                """
            )
        )
    sys.path.insert(0, str(tmp_path))
    try:
        yield "fake_modules_pkg"
    finally:
        sys.path.remove(str(tmp_path))
        for key in [k for k in sys.modules if k.startswith("fake_modules_pkg")]:
            del sys.modules[key]


async def test_openapi_and_docs(client: AsyncClient) -> None:
    spec = (await client.get("/api/v1/openapi.json")).json()
    assert spec["info"]["title"] == "Montaro API"
    assert "/api/v1/health" in spec["paths"]
    assert (await client.get("/api/docs")).status_code == 200


async def test_module_router_discovered_automatically(fake_modules: str) -> None:
    app = create_app(modules_package=fake_modules)
    paths = list(app.openapi()["paths"])
    assert paths == ["/api/v1/alpha/ping", "/api/v1/beta/ping"]
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as http:
        assert (await http.get("/api/v1/beta/ping")).json() == {"module": "beta"}


async def test_request_id_is_echoed_or_generated(client: AsyncClient) -> None:
    given = "6f1c2a3e-5b7d-4c8e-9f0a-1b2c3d4e5f60"
    response = await client.get("/api/v1/health", headers={"X-Request-ID": given})
    assert response.headers["X-Request-ID"] == given
    generated = await client.get("/api/v1/health", headers={"X-Request-ID": "not-a-uuid"})
    assert generated.headers["X-Request-ID"] != "not-a-uuid"
    assert len(generated.headers["X-Request-ID"]) == 36


async def test_cors_allows_web_origin(client: AsyncClient) -> None:
    response = await client.options(
        "/api/v1/health",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "GET"},
    )
    assert response.headers["access-control-allow-origin"] == "http://localhost:3000"
