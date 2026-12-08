"""POST /api/v1/trails/{slug}/ask: answers only from the page's facts.

The tests with the `db` fixture need MongoDB and run in CI; the others run anywhere.
"""

import uuid
from typing import Any

import fakeredis
import pytest
from factories import trail_factory, user_factory
from fastapi import FastAPI
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.modules.ai_search.llm import LLMUnavailableError, Tool, ToolCall
from montaro_api.modules.ai_search.router import configured_llm
from montaro_api.modules.trail_assistant.service import (
    LIMIT_PER_HOUR,
    REFUSAL,
    SAFETY_ANSWER,
    check_rate_limit,
    checked,
    is_safety_question,
    numbers_supported,
)

URL = "/api/v1/trails/{slug}/ask"

FACTS: dict[str, Any] = {
    "trail": {"name": "Cabana Omu", "length_m": 9800, "duration_s": 16_200, "ref": "TR 2"},
    "elevation": {"min_ele_m": 1500, "max_ele_m": 2505, "ascent_m": 1005, "descent_m": 20},
    "steepest": {"sections": [{"start_m": 200.0, "end_m": 400.0, "grade_pct": 18.5}]},
    "pois": {"total": 3, "count_by_category": {"hut": 3}, "listed": []},
}


class FakeLLM:
    provider = "anthropic"
    model = "fake-model"

    def __init__(self, answer: dict[str, Any] | Exception) -> None:
        self.answer = answer
        self.calls = 0
        self.prompts: list[str] = []

    async def call_tool(
        self, *, system: str, prompt: str, tool: Tool, max_tokens: int = 2048
    ) -> ToolCall:
        self.calls += 1
        self.prompts.append(prompt)
        if isinstance(self.answer, Exception):
            raise self.answer
        return ToolCall(name=tool.name, input=self.answer, model=self.model)


def use_llm(app: FastAPI, llm: FakeLLM) -> FakeLLM:
    app.dependency_overrides[configured_llm] = lambda: llm
    return llm


# --- numbers ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "answer",
    [
        "Traseul are 9,8 km.",  # 9800 m
        "Traseul are 9800 m.",
        "The trail is 9.8 km long.",
        "Durează 4 h 30 min.",  # 16200 s
        "Durează 4,5 ore.",
        "Durează 270 de minute.",
        "Sunt 3 cabane.",
        "Cea mai abruptă porțiune are 18,5 %, între 200 m și 400 m.",
        "Urcarea este de 1.005 m.",
        "Traseul are marcajul TR 2.",
        "Altitudinea maximă este de 2505 m.",
        "Traseul are 10 km.",  # 9.8 km rounded to its own precision
    ],
)
def test_numerele_existente_in_fapte_sunt_acceptate(answer: str) -> None:
    assert numbers_supported(answer, FACTS)


@pytest.mark.parametrize(
    "answer",
    [
        "Sunt 7 cabane.",
        "Traseul are 12 km.",
        "Traseul are 9,9 km.",
        "Durează 5 h.",
        "Urcarea este de 1.600 m.",
    ],
)
def test_numerele_inexistente_sunt_respinse(answer: str) -> None:
    assert not numbers_supported(answer, FACTS)


def test_numar_inexistent_inlocuit_cu_refuz() -> None:
    result = checked("Sunt 7 cabane pe traseu.", ["pois"], FACTS, "ro")
    assert result.refused is True
    assert result.answer == REFUSAL["ro"]
    assert result.used_fields == []


def test_raspuns_valid_pastreaza_campurile() -> None:
    result = checked("Sunt 3 cabane pe traseu.", ["pois"], FACTS, "ro")
    assert (result.refused, result.used_fields) == (False, ["pois"])


def test_raspuns_fara_campuri_sau_cu_afirmatii_de_siguranta_este_refuzat() -> None:
    assert checked("Traseul are 9,8 km.", [], FACTS, "ro").refused
    assert checked("Traseul este sigur și are 9,8 km.", ["trail"], FACTS, "ro").refused
    assert checked("The trail is safe.", ["trail"], FACTS, "en").answer == REFUSAL["en"]
    assert checked("Traseul e fără pericol.", ["trail"], FACTS, "ro").refused


def test_refuzul_modelului_ramane_refuz() -> None:
    result = checked(REFUSAL["ro"], [], FACTS, "ro")
    assert (result.refused, result.answer) == (True, REFUSAL["ro"])


# --- safety questions ------------------------------------------------------------------------


@pytest.mark.parametrize(
    "question",
    [
        "Este sigur traseul?",
        "E periculos pe ceață?",
        "Care e SIGURANȚA pe creastă?",
        "Ce riscuri sunt?",
        "Is it safe in winter?",
        "Any danger of falling?",
        "Is it a risky trail",
    ],
)
def test_intrebarile_de_siguranta_sunt_recunoscute(question: str) -> None:
    assert is_safety_question(question)


def test_intrebarile_obisnuite_nu_sunt_de_siguranta() -> None:
    assert not is_safety_question("Câte cabane sunt pe traseu?")
    assert not is_safety_question("Unde e cea mai abruptă porțiune?")


# --- rate limit ------------------------------------------------------------------------------


async def test_limita_pe_ora_este_10_pe_utilizator() -> None:
    redis = fakeredis.aioredis.FakeRedis(decode_responses=True)
    user = uuid.uuid4()
    for _ in range(LIMIT_PER_HOUR):
        await check_rate_limit(redis, user)
    with pytest.raises(AppError) as error:
        await check_rate_limit(redis, user)
    assert (error.value.status, error.value.code) == (429, "rate_limited")
    await check_rate_limit(redis, uuid.uuid4())


# --- the endpoint (MongoDB, CI) ----------------------------------------------------------------


async def setup_trail(db: Database) -> str:
    trail = await trail_factory(db, length_m=9800, ascent_m=1005, descent_m=20)
    return str(trail["slug"])


async def test_raspuns_din_fapte(
    client: AsyncClient, app: FastAPI, db: Database, login_as: Any
) -> None:
    slug = await setup_trail(db)
    await login_as(await user_factory(db))
    llm = use_llm(app, FakeLLM({"answer": "Traseul are 9,8 km.", "used_fields": ["trail"]}))
    response = await client.post(URL.format(slug=slug), json={"question": "Cât de lung e?"})
    assert response.status_code == 200
    assert response.json() == {
        "answer": "Traseul are 9,8 km.",
        "used_fields": ["trail"],
        "refused": False,
    }
    assert "FACTS:" in llm.prompts[0]
    assert "9800" in llm.prompts[0]


async def test_numar_inventat_este_inlocuit_cu_refuzul(
    client: AsyncClient, app: FastAPI, db: Database, login_as: Any
) -> None:
    slug = await setup_trail(db)
    await login_as(await user_factory(db))
    use_llm(app, FakeLLM({"answer": "Traseul are 42 km.", "used_fields": ["trail"]}))
    response = await client.post(URL.format(slug=slug), json={"question": "Cât de lung e?"})
    assert response.json() == {"answer": REFUSAL["ro"], "used_fields": [], "refused": True}


async def test_intrebarea_de_siguranta_nu_apeleaza_modelul(
    client: AsyncClient, app: FastAPI, db: Database, login_as: Any
) -> None:
    slug = await setup_trail(db)
    await login_as(await user_factory(db))
    llm = use_llm(app, FakeLLM({"answer": "Da, e sigur.", "used_fields": ["trail"]}))
    response = await client.post(URL.format(slug=slug), json={"question": "E sigur traseul?"})
    assert response.status_code == 200
    assert response.json()["answer"] == SAFETY_ANSWER["ro"]
    assert llm.calls == 0


async def test_fara_sesiune_401(client: AsyncClient, app: FastAPI, db: Database) -> None:
    slug = await setup_trail(db)
    use_llm(app, FakeLLM({"answer": "x", "used_fields": []}))
    response = await client.post(URL.format(slug=slug), json={"question": "Cât de lung e?"})
    assert response.status_code == 401


async def test_limita_pe_ora_in_endpoint(
    client: AsyncClient, app: FastAPI, db: Database, login_as: Any
) -> None:
    slug = await setup_trail(db)
    await login_as(await user_factory(db))
    use_llm(app, FakeLLM({"answer": "Traseul are 9,8 km.", "used_fields": ["trail"]}))
    for _ in range(LIMIT_PER_HOUR):
        ok = await client.post(URL.format(slug=slug), json={"question": "Cât de lung e?"})
        assert ok.status_code == 200
    blocked = await client.post(URL.format(slug=slug), json={"question": "Cât de lung e?"})
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "rate_limited"


async def test_furnizor_indisponibil_502(
    client: AsyncClient, app: FastAPI, db: Database, login_as: Any
) -> None:
    slug = await setup_trail(db)
    await login_as(await user_factory(db))
    use_llm(app, FakeLLM(LLMUnavailableError("http_500")))
    response = await client.post(URL.format(slug=slug), json={"question": "Cât de lung e?"})
    assert (response.status_code, response.json()["error"]["code"]) == (
        502,
        "provider_unavailable",
    )


async def test_fara_furnizor_503(
    client: AsyncClient, db: Database, login_as: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    from montaro_api.modules.ai_search.settings import get_ai_settings

    monkeypatch.delenv("MONTARO_AI_API_KEY", raising=False)
    get_ai_settings.cache_clear()
    slug = await setup_trail(db)
    await login_as(await user_factory(db))
    response = await client.post(URL.format(slug=slug), json={"question": "Cât de lung e?"})
    assert (response.status_code, response.json()["error"]["code"]) == (
        503,
        "provider_not_configured",
    )


async def test_intrebare_prea_scurta_sau_prea_lunga_422(
    client: AsyncClient, app: FastAPI, db: Database, login_as: Any
) -> None:
    slug = await setup_trail(db)
    await login_as(await user_factory(db))
    use_llm(app, FakeLLM({"answer": "x", "used_fields": []}))
    short = await client.post(URL.format(slug=slug), json={"question": "Cât?"})
    long = await client.post(URL.format(slug=slug), json={"question": "a" * 301})
    assert (short.status_code, long.status_code) == (422, 422)
