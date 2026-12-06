"""Error format for app errors, validation, HTTP errors and unexpected exceptions."""

import json

import pytest
from fastapi import APIRouter, FastAPI, Query
from httpx import AsyncClient
from montaro_api.core.errors import AppError
from montaro_api.main import include_api_router

router = APIRouter(prefix="/test-errors")


@router.get("/app")
async def raise_app_error() -> None:
    raise AppError("conflict", 409, "Already exists.", {"slug": "x"})


@router.get("/validate")
async def validate(limit: int = Query(ge=1)) -> dict[str, int]:
    return {"limit": limit}


@router.get("/boom")
async def boom() -> None:
    raise RuntimeError("secret internal detail")


@pytest.fixture(autouse=True)
def _routes(app: FastAPI) -> None:
    include_api_router(app, router)


async def test_app_error_format(client: AsyncClient) -> None:
    response = await client.get("/api/v1/test-errors/app")
    assert response.status_code == 409
    assert response.json() == {
        "error": {"code": "conflict", "message": "Already exists.", "details": {"slug": "x"}}
    }


async def test_validation_error_has_fields(client: AsyncClient) -> None:
    response = await client.get("/api/v1/test-errors/validate", params={"limit": 0})
    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "validation_error"
    assert error["details"]["fields"] == [{"field": "limit", "issue": "greater_than_equal"}]


async def test_not_found_uses_same_format(client: AsyncClient) -> None:
    response = await client.get("/api/v1/does-not-exist")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"


async def test_unexpected_error_is_500_without_internals(
    client: AsyncClient, capsys: pytest.CaptureFixture[str]
) -> None:
    response = await client.get("/api/v1/test-errors/boom")
    assert response.status_code == 500
    assert response.json() == {
        "error": {"code": "internal_error", "message": "Internal server error.", "details": {}}
    }
    assert "secret internal detail" not in response.text
    request_id = response.headers["X-Request-ID"]
    events = [
        json.loads(line) for line in capsys.readouterr().out.splitlines() if line.startswith("{")
    ]
    errors = [e for e in events if e.get("event") == "unhandled_error"]
    assert errors and errors[0]["request_id"] == request_id
    assert "RuntimeError" in errors[0]["exception"]
