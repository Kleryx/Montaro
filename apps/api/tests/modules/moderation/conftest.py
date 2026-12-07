"""Simulated moderation handlers and helpers."""

import uuid
from collections.abc import Awaitable, Callable
from datetime import datetime
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.security import CurrentUser
from montaro_api.modules.moderation import service
from tests.factories import user_factory

Login = Callable[..., Awaitable[CurrentUser]]


class FakeHandler:
    """Content lives in `items`; every call is recorded in `calls`."""

    def __init__(self, with_pending: bool = False) -> None:
        self.items: dict[uuid.UUID, dict[str, Any]] = {}
        self.calls: list[tuple[str, uuid.UUID]] = []
        self.pending: list[dict[str, Any]] = []
        if with_pending:
            self.list_pending = self._list_pending  # only some handlers have it

    def add(
        self, author: Document, text: str = "Un text", image_url: str | None = None
    ) -> uuid.UUID:
        target_id = uuid.uuid4()
        self.items[target_id] = {
            "text": text,
            "image_url": image_url,
            "author": {"id": author["_id"], "display_name": author["display_name"]},
        }
        return target_id

    async def preview(self, db: Database, target_id: uuid.UUID) -> dict[str, Any] | None:
        return self.items.get(target_id)

    async def hide(self, db: Database, target_id: uuid.UUID) -> None:
        self.calls.append(("hide", target_id))

    async def unhide(self, db: Database, target_id: uuid.UUID) -> None:
        self.calls.append(("unhide", target_id))

    async def delete(self, db: Database, target_id: uuid.UUID) -> None:
        self.calls.append(("delete", target_id))
        self.items.pop(target_id, None)

    async def _list_pending(self, db: Database, limit: int = 50) -> list[dict[str, Any]]:
        return self.pending[:limit]

    def called(self, name: str) -> list[uuid.UUID]:
        return [target for call, target in self.calls if call == name]


@pytest.fixture
def review() -> FakeHandler:
    return FakeHandler()


@pytest.fixture
def photo() -> FakeHandler:
    return FakeHandler(with_pending=True)


@pytest.fixture(autouse=True)
def handlers(app: FastAPI, review: FakeHandler, photo: FakeHandler) -> dict[str, Any]:
    registered: dict[str, Any] = {"review": review, "photo": photo}

    async def override() -> dict[str, Any]:
        return registered

    app.dependency_overrides[service.get_handlers] = override
    return registered


async def flag(
    client: AsyncClient, target_type: str, target_id: uuid.UUID, reason: str = "spam", **extra: Any
) -> Any:
    return await client.post(
        "/api/v1/flags",
        json={"target": {"type": target_type, "id": str(target_id)}, "reason": reason, **extra},
    )


async def flag_as_new_users(
    client: AsyncClient,
    db: Database,
    login_as: Login,
    target_type: str,
    target_id: uuid.UUID,
    count: int,
    reasons: tuple[str, ...] = ("spam",),
) -> None:
    for i in range(count):
        await login_as(await user_factory(db))
        response = await flag(client, target_type, target_id, reasons[i % len(reasons)])
        assert response.status_code == 201, response.text


async def moderator(db: Database, login_as: Login, role: str = "moderator") -> Document:
    user = await user_factory(db)
    await login_as(user, roles=[role])
    return user


async def audit_entries(db: Database, prefix: str = "moderation.") -> list[Document]:
    return [
        e
        async for e in db[m.AUDIT_LOG]
        .find({"action": {"$regex": f"^{prefix}"}})
        .sort("created_at", 1)
    ]


def when(value: datetime) -> float:
    return value.timestamp()
