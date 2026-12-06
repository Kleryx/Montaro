"""Cursor pagination: opaque base64url cursor of {"k": sort key, "id": last id}."""

import base64
import binascii
import json
from dataclasses import dataclass
from typing import Annotated, Any

from fastapi import Query
from pydantic import BaseModel

from montaro_api.core.errors import AppError

DEFAULT_LIMIT = 20
MAX_LIMIT = 100


class Page[T](BaseModel):
    items: list[T]
    next_cursor: str | None = None


@dataclass(frozen=True)
class Cursor:
    k: Any
    id: str


@dataclass(frozen=True)
class PageParams:
    limit: int
    cursor: Cursor | None


def encode_cursor(k: Any, id: Any) -> str:
    raw = json.dumps({"k": k, "id": str(id)}, separators=(",", ":"), default=str)
    return base64.urlsafe_b64encode(raw.encode()).rstrip(b"=").decode()


def decode_cursor(cursor: str) -> Cursor:
    invalid = AppError(
        "validation_error",
        422,
        "The request is not valid.",
        {"fields": [{"field": "cursor", "issue": "invalid"}]},
    )
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4))
        data = json.loads(raw)
    except (binascii.Error, ValueError, UnicodeDecodeError) as exc:
        raise invalid from exc
    if not isinstance(data, dict) or set(data) != {"k", "id"} or not isinstance(data["id"], str):
        raise invalid
    return Cursor(k=data["k"], id=data["id"])


def page_params(
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = DEFAULT_LIMIT,
    cursor: Annotated[str | None, Query()] = None,
) -> PageParams:
    return PageParams(limit=limit, cursor=decode_cursor(cursor) if cursor else None)
