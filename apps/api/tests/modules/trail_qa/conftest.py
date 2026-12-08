"""Helpers for the trail_qa tests."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.trail_qa.schema import ANSWERS, QUESTIONS
from tests.factories import user_factory

LoginAs = Any
LONG_TEXT = "Mai e apă la izvorul de sub cabană?"


def questions_url(slug: str) -> str:
    return f"/api/v1/trails/{slug}/questions"


def answers_url(question_id: Any) -> str:
    return f"/api/v1/questions/{question_id}/answers"


async def verified_user(db: Database, **fields: Any) -> Document:
    return await user_factory(db, email_verified_at=datetime.now(UTC), **fields)


async def as_user(db: Database, login_as: LoginAs, **fields: Any) -> Document:
    user = await verified_user(db, **fields)
    await login_as(user)
    return user


async def ask(client: AsyncClient, slug: str, text: str = LONG_TEXT) -> dict[str, Any]:
    response = await client.post(questions_url(slug), json={"text": text})
    assert response.status_code == 201, response.text
    out: dict[str, Any] = response.json()
    return out


async def question_row(
    db: Database,
    trail: Document,
    user: Document,
    *,
    status: str = "visible",
    minutes_ago: int = 0,
    text: str = LONG_TEXT,
    notified: bool = False,
) -> Document:
    stamp = datetime.now(UTC) - timedelta(minutes=minutes_ago)
    doc: Document = {
        "_id": uuid.uuid4(),
        "trail_id": trail["_id"],
        "user_id": user["_id"],
        "text": text,
        "status": status,
        "author_notified_at": stamp if notified else None,
        "created_at": stamp,
    }
    await db[QUESTIONS].insert_one(doc)
    return doc


async def answer_row(
    db: Database,
    question: Document,
    user: Document,
    *,
    status: str = "visible",
    minutes_ago: int = 0,
    text: str = "Da, curge tot anul.",
) -> Document:
    doc: Document = {
        "_id": uuid.uuid4(),
        "question_id": question["_id"],
        "trail_id": question["trail_id"],
        "user_id": user["_id"],
        "text": text,
        "status": status,
        "created_at": datetime.now(UTC) - timedelta(minutes=minutes_ago),
    }
    await db[ANSWERS].insert_one(doc)
    return doc


async def grant(
    db: Database, user: Document, role: str, scope_type: str | None = None, scope_id: Any = None
) -> None:
    await db[m.USER_ROLES].insert_one(
        {
            "_id": uuid.uuid4(),
            "user_id": user["_id"],
            "role": role,
            "scope_type": scope_type,
            "scope_id": scope_id,
            "granted_at": datetime.now(UTC),
        }
    )
