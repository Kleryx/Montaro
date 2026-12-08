"""The `question` and `answer` moderation handlers: preview, hide, unhide and delete."""

import uuid

import pytest
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.core.registry import collect_moderation_handlers
from montaro_api.modules.trail_qa import moderation
from montaro_api.modules.trail_qa.schema import ANSWERS, QUESTIONS
from tests.factories import trail_factory, user_factory

from .conftest import LoginAs, answer_row, answers_url, as_user, question_row, questions_url

pytestmark = pytest.mark.usefixtures("db")

questions = moderation.HANDLERS["question"]
answers = moderation.HANDLERS["answer"]


def test_handlers_are_discovered() -> None:
    assert set(moderation.HANDLERS) == {"question", "answer"}
    found = collect_moderation_handlers()
    assert "question" in found
    assert "answer" in found


async def test_preview_shows_the_text_and_the_author(db: Database) -> None:
    author = await user_factory(db, display_name="Ana Pop")
    question = await question_row(db, await trail_factory(db), author, text="Mai e apă la izvor?")
    answer = await answer_row(db, question, author, text="Da.")
    assert await questions.preview(db, question["_id"]) == {
        "text": "Mai e apă la izvor?",
        "image_url": None,
        "author": {"id": author["_id"], "display_name": "Ana Pop"},
    }
    assert (await answers.preview(db, answer["_id"]) or {})["text"] == "Da."
    assert await questions.preview(db, uuid.uuid4()) is None
    assert await answers.preview(db, uuid.uuid4()) is None


async def test_hide_and_unhide_a_question(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    question = await question_row(db, trail, await user_factory(db))
    await as_user(db, login_as)
    await questions.hide(db, question["_id"])
    assert (await client.get(questions_url(trail["slug"]))).json()["items"] == []
    assert (await client.post(answers_url(question["_id"]), json={"text": "x"})).status_code == 404
    await questions.unhide(db, question["_id"])
    items = (await client.get(questions_url(trail["slug"]))).json()["items"]
    assert [q["id"] for q in items] == [str(question["_id"])]


async def test_hide_and_unhide_an_answer(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    question = await question_row(db, trail, await user_factory(db))
    answer = await answer_row(db, question, await user_factory(db))
    await as_user(db, login_as)
    await answers.hide(db, answer["_id"])
    item = (await client.get(questions_url(trail["slug"]))).json()["items"][0]
    assert item["answers"] == []
    await answers.unhide(db, answer["_id"])
    item = (await client.get(questions_url(trail["slug"]))).json()["items"][0]
    assert [a["id"] for a in item["answers"]] == [str(answer["_id"])]


async def test_delete_removes_the_question_with_its_answers_and_is_idempotent(
    db: Database,
) -> None:
    question = await question_row(db, await trail_factory(db), await user_factory(db))
    await answer_row(db, question, await user_factory(db))
    await questions.delete(db, question["_id"])
    assert await db[QUESTIONS].count_documents({}) == 0
    assert await db[ANSWERS].count_documents({}) == 0
    await questions.delete(db, question["_id"])


async def test_delete_removes_only_the_answer(db: Database) -> None:
    question = await question_row(db, await trail_factory(db), await user_factory(db))
    answer = await answer_row(db, question, await user_factory(db))
    await answers.delete(db, answer["_id"])
    assert await db[ANSWERS].count_documents({}) == 0
    assert await db[QUESTIONS].count_documents({}) == 1
    await answers.delete(db, answer["_id"])
