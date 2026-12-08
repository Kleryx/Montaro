"""Helpers for the groups tests: request bodies and shortcuts for the common steps."""

import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any

import pytest
from factories import user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.core.security import CurrentUser
from montaro_api.modules.plans.schema import PLANS

URL = "/api/v1/groups"
LoginAs = Callable[..., Awaitable[CurrentUser]]


def group_body(**overrides: Any) -> dict[str, Any]:
    return {
        "name": "Spre Cabana Caraiman",
        "plan_id": None,
        "trail_id": None,
        "start_at": "2026-07-18T06:00:00+03:00",
        "meeting_point": {"lon": 25.4570, "lat": 45.4040, "label": "Gara Bușteni"},
        "notes": "Pornim la șase, apă și o haină groasă pentru fiecare.",
        **overrides,
    }


def error(response: Any) -> dict[str, Any]:
    body: dict[str, Any] = response.json()["error"]
    return body


async def add_plan(db: Database, user_id: uuid.UUID, name: str = "Plan privat") -> uuid.UUID:
    plan_id = uuid.uuid4()
    stamp = datetime(2026, 5, 1, 10, 0, tzinfo=UTC)
    coords = [[25.4570, 45.4040, 1250.0], [25.4555, 45.4200, 1500.0]]
    await db[PLANS].insert_one(
        {
            "_id": plan_id,
            "user_id": user_id,
            "name": name,
            "description": None,
            "profile": "hiking",
            "waypoints": [{"lon": c[0], "lat": c[1]} for c in coords],
            "geometry": {"type": "LineString", "coordinates": coords},
            "stats": {
                "length_m": 1800,
                "ascent_m": 250,
                "descent_m": 0,
                "duration_s": 3000,
                "min_ele_m": 1250,
                "max_ele_m": 1500,
            },
            "visibility": "private",
            "created_at": stamp,
            "updated_at": stamp,
        }
    )
    return plan_id


class Scene:
    """An organizer and a group, plus helpers to act as other people."""

    def __init__(self, db: Database, client: AsyncClient, login_as: LoginAs) -> None:
        self.db = db
        self.client = client
        self.login_as = login_as
        self.organizer: Document = {}
        self.group_id = ""

    async def start(self, **overrides: Any) -> "Scene":
        self.organizer = await user_factory(self.db, display_name="Ioana Organizatoarea")
        await self.login_as(self.organizer)
        response = await self.client.post(URL, json=group_body(**overrides))
        assert response.status_code == 201, response.text
        self.group_id = response.json()["id"]
        return self

    @property
    def url(self) -> str:
        return f"{URL}/{self.group_id}"

    async def act_as(self, user: Document) -> None:
        await self.login_as(user)

    async def invite_token(self) -> str:
        """Asks an invitation as the organizer and returns its token."""
        await self.act_as(self.organizer)
        response = await self.client.post(f"{self.url}/invites")
        assert response.status_code == 201, response.text
        return str(response.json()["invite_url"]).split("token=")[1]

    async def join(self, user: Document) -> Document:
        token = await self.invite_token()
        await self.act_as(user)
        response = await self.client.post(f"{URL}/join", json={"token": token})
        assert response.status_code == 200, response.text
        return user

    async def new_member(self, **overrides: Any) -> Document:
        user = await user_factory(self.db, **overrides)
        return await self.join(user)


@pytest.fixture
def scene(db: Database, client: AsyncClient, login_as: LoginAs) -> Scene:
    return Scene(db, client, login_as)
