"""POST /api/v1/translate: cache, invalid targets, language rule, missing provider, hourly limit.

The provider is a fake; no test calls a real service. The tests with the `db` fixture need
MongoDB and run in CI; the language rule runs anywhere.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.modules.ai_search.llm import LLMUnavailableError, Tool, ToolCall
from montaro_api.modules.reviews.schema import REVIEWS
from montaro_api.modules.trail_qa.schema import ANSWERS, QUESTIONS
from montaro_api.modules.trail_reports.schema import TRAIL_REPORTS
from montaro_api.modules.translation.router import translation_llm
from montaro_api.modules.translation.schema import TRANSLATIONS
from montaro_api.modules.translation.service import LIMIT_PER_HOUR, is_romanian
from tests.factories import trail_factory, user_factory

URL = "/api/v1/translate"
RO = "Poteca este bine marcată și are multă umbră."
EN = "The path is well marked and has plenty of shade."


class FakeLLM:
    provider = "anthropic"
    model = "fake-model"

    def __init__(self, answer: dict[str, Any] | Exception | None = None) -> None:
        self.answer = answer if answer is not None else {"text": "Translated."}
        self.prompts: list[str] = []

    async def call_tool(
        self, *, system: str, prompt: str, tool: Tool, max_tokens: int = 2048
    ) -> ToolCall:
        self.prompts.append(prompt)
        if isinstance(self.answer, Exception):
            raise self.answer
        return ToolCall(name=tool.name, input=self.answer, model=self.model)


def use_llm(app: FastAPI, llm: FakeLLM | None) -> None:
    app.dependency_overrides[translation_llm] = lambda: llm


# --- the language rule (no database) ---------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "romanian"),
    [
        (RO, True),
        ("Frumos și bine", False),  # one letter and one word are not enough
        ("Frumos și ușor, mulțumesc", True),  # two letters: ș and ț
        ("Traseu fără probleme, mulțumesc", True),
        ("Merge pe la stână", True),  # two common words
        ("Merge pe stână", True),  # two letters: â and ă
        ("The trail is nice and it is on la", False),
        ("Not bad at all", False),
        ("", False),
        ("Muncel ş ţ", True),  # cedilla forms count
        ("este nu", True),
        ("Este frumos", False),
    ],
)
def test_regula_limbii(text: str, romanian: bool) -> None:
    assert is_romanian(text) is romanian


# --- the endpoint ----------------------------------------------------------------------------


async def make_review(db: Database, text: str, status: str = "visible") -> uuid.UUID:
    trail = await trail_factory(db)
    author = await user_factory(db)
    now = datetime.now(UTC)
    row = {
        "_id": uuid.uuid4(),
        "trail_id": trail["_id"],
        "user_id": author["_id"],
        "rating": 4,
        "text": text,
        "hiked_on": "2026-08-01",
        "status": status,
        "helpful_count": 0,
        "created_at": now,
        "updated_at": now,
    }
    await db[REVIEWS].insert_one(row)
    return row["_id"]


async def ask(client: AsyncClient, target_type: str, target_id: Any, to: str) -> Any:
    return await client.post(
        URL, json={"target_type": target_type, "target_id": str(target_id), "to": to}
    )


def code(response: Any) -> str:
    return str(response.json()["error"]["code"])


@pytest.mark.usefixtures("db")
async def test_translates_once_then_comes_from_the_cache(
    client: AsyncClient, app: FastAPI, db: Database, login_as: Any
) -> None:
    await login_as(await user_factory(db))
    llm = FakeLLM({"text": EN})
    use_llm(app, llm)
    review_id = await make_review(db, RO)

    first = await ask(client, "review", review_id, "en")
    assert first.status_code == 200, first.text
    assert first.json() == {"text": EN, "provider": "anthropic", "cached": False}
    second = await ask(client, "review", review_id, "en")
    assert second.json() == {"text": EN, "provider": "anthropic", "cached": True}
    assert len(llm.prompts) == 1
    assert RO in llm.prompts[0]
    assert await db[TRANSLATIONS].count_documents({}) == 1
    # The original is untouched.
    assert (await db[REVIEWS].find_one({"_id": review_id}))["text"] == RO  # type: ignore[index]

    # A cached translation does not need the provider.
    use_llm(app, None)
    third = await ask(client, "review", review_id, "en")
    assert third.status_code == 200
    assert third.json()["cached"] is True


@pytest.mark.usefixtures("db")
async def test_an_edited_text_is_translated_again(
    client: AsyncClient, app: FastAPI, db: Database, login_as: Any
) -> None:
    await login_as(await user_factory(db))
    llm = FakeLLM()
    use_llm(app, llm)
    review_id = await make_review(db, RO)
    await ask(client, "review", review_id, "en")
    await db[REVIEWS].update_one({"_id": review_id}, {"$set": {"text": RO + " Recomand."}})
    again = await ask(client, "review", review_id, "en")
    assert again.json()["cached"] is False
    assert len(llm.prompts) == 2


@pytest.mark.usefixtures("db")
async def test_translates_romanian_to_english_and_back_for_every_target_type(
    client: AsyncClient, app: FastAPI, db: Database, login_as: Any
) -> None:
    user = await user_factory(db)
    await login_as(user)
    use_llm(app, FakeLLM())
    trail = await trail_factory(db)
    now = datetime.now(UTC)
    ids = {name: uuid.uuid4() for name in ("report", "question", "answer")}
    await db[TRAIL_REPORTS].insert_one(
        {
            "_id": ids["report"], "trail_id": trail["_id"], "author_id": user["_id"],
            "hiked_on": now, "conditions": ["good"], "text": EN, "status": "visible",
            "created_at": now,
        }
    )  # fmt: skip
    await db[QUESTIONS].insert_one(
        {
            "_id": ids["question"], "trail_id": trail["_id"], "user_id": user["_id"],
            "text": EN, "status": "visible", "created_at": now,
        }
    )  # fmt: skip
    await db[ANSWERS].insert_one(
        {
            "_id": ids["answer"], "question_id": ids["question"], "trail_id": trail["_id"],
            "user_id": user["_id"], "text": RO, "status": "visible", "created_at": now,
        }
    )  # fmt: skip
    for kind, to in (("report", "ro"), ("question", "ro"), ("answer", "en")):
        response = await ask(client, kind, ids[kind], to)
        assert response.status_code == 200, (kind, response.text)


@pytest.mark.usefixtures("db")
async def test_invalid_targets(
    client: AsyncClient, app: FastAPI, db: Database, login_as: Any
) -> None:
    await login_as(await user_factory(db))
    use_llm(app, FakeLLM())
    hidden = await make_review(db, RO, status="hidden")
    for target_id in (hidden, uuid.uuid4()):
        response = await ask(client, "review", target_id, "en")
        assert (response.status_code, code(response)) == (422, "invalid_target")
    # A missing collection behaves like a missing row.
    response = await ask(client, "answer", uuid.uuid4(), "en")
    assert (response.status_code, code(response)) == (422, "invalid_target")
    bad = await client.post(URL, json={"target_type": "photo", "target_id": "x", "to": "en"})
    assert bad.status_code == 422


@pytest.mark.usefixtures("db")
async def test_translation_not_needed(
    client: AsyncClient, app: FastAPI, db: Database, login_as: Any
) -> None:
    await login_as(await user_factory(db))
    llm = FakeLLM()
    use_llm(app, llm)
    empty = await make_review(db, "")
    ro = await make_review(db, RO)
    en = await make_review(db, EN)
    for review_id, to in ((empty, "en"), (empty, "ro"), (ro, "ro"), (en, "en")):
        response = await ask(client, "review", review_id, to)
        assert (response.status_code, code(response)) == (422, "translation_not_needed")
    assert llm.prompts == []


@pytest.mark.usefixtures("db")
async def test_without_a_provider_the_answer_is_503(
    client: AsyncClient, app: FastAPI, db: Database, login_as: Any
) -> None:
    await login_as(await user_factory(db))
    use_llm(app, None)
    review_id = await make_review(db, RO)
    response = await ask(client, "review", review_id, "en")
    assert (response.status_code, code(response)) == (503, "provider_not_configured")
    assert await db[TRANSLATIONS].count_documents({}) == 0


@pytest.mark.usefixtures("db")
@pytest.mark.parametrize(
    "answer", [LLMUnavailableError("http_500"), {"text": "  "}, {"other": "x"}]
)
async def test_a_provider_failure_is_502_and_is_not_cached(
    client: AsyncClient,
    app: FastAPI,
    db: Database,
    login_as: Any,
    answer: dict[str, Any] | Exception,
) -> None:
    await login_as(await user_factory(db))
    use_llm(app, FakeLLM(answer))
    review_id = await make_review(db, RO)
    response = await ask(client, "review", review_id, "en")
    assert (response.status_code, code(response)) == (502, "provider_unavailable")
    assert await db[TRANSLATIONS].count_documents({}) == 0


@pytest.mark.usefixtures("db")
async def test_requires_a_signed_in_user(client: AsyncClient, app: FastAPI, db: Database) -> None:
    use_llm(app, FakeLLM())
    response = await ask(client, "review", await make_review(db, RO), "en")
    assert response.status_code == 401


@pytest.mark.usefixtures("db")
async def test_the_hourly_limit_is_applied(
    client: AsyncClient, app: FastAPI, db: Database, login_as: Any
) -> None:
    await login_as(await user_factory(db))
    use_llm(app, FakeLLM())
    review_id = await make_review(db, RO)
    for _ in range(LIMIT_PER_HOUR):
        assert (await ask(client, "review", review_id, "en")).status_code == 200
    response = await ask(client, "review", review_id, "en")
    assert (response.status_code, code(response)) == (429, "rate_limited")
    assert "retry-after" in response.headers
