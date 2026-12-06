"""Opaque cursors and page parameters."""

from typing import Annotated

import pytest
from fastapi import APIRouter, Depends, FastAPI
from httpx import AsyncClient
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Page, PageParams, decode_cursor, encode_cursor, page_params
from montaro_api.main import include_api_router

router = APIRouter(prefix="/test-pages")


@router.get("")
async def pages(params: Annotated[PageParams, Depends(page_params)]) -> Page[int]:
    start = int(params.cursor.id) + 1 if params.cursor else 0
    items = list(range(start, min(start + params.limit, 250)))
    next_cursor = encode_cursor(items[-1], items[-1]) if items and items[-1] < 249 else None
    return Page[int](items=items, next_cursor=next_cursor)


@pytest.fixture(autouse=True)
def _routes(app: FastAPI) -> None:
    include_api_router(app, router)


def test_cursor_round_trip() -> None:
    cursor = encode_cursor("2026-01-01T00:00:00Z", "abc")
    assert "=" not in cursor
    decoded = decode_cursor(cursor)
    assert (decoded.k, decoded.id) == ("2026-01-01T00:00:00Z", "abc")


@pytest.mark.parametrize("bad", ["%%%", "bm90LWpzb24", "eyJ4IjogMX0"])
def test_invalid_cursor(bad: str) -> None:
    with pytest.raises(AppError) as exc:
        decode_cursor(bad)
    assert exc.value.code == "validation_error"


async def test_default_limit_and_next_page(client: AsyncClient) -> None:
    first = (await client.get("/api/v1/test-pages")).json()
    assert first["items"] == list(range(20))
    second = (
        await client.get("/api/v1/test-pages", params={"cursor": first["next_cursor"]})
    ).json()
    assert second["items"][0] == 20


async def test_limit_bounds(client: AsyncClient) -> None:
    assert (
        len((await client.get("/api/v1/test-pages", params={"limit": 100})).json()["items"]) == 100
    )
    too_many = await client.get("/api/v1/test-pages", params={"limit": 101})
    assert too_many.status_code == 422
    bad_cursor = await client.get("/api/v1/test-pages", params={"cursor": "%%%"})
    assert bad_cursor.json()["error"]["details"]["fields"] == [
        {"field": "cursor", "issue": "invalid"}
    ]
