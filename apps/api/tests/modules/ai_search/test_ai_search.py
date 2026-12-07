"""POST /api/v1/ai-search: validation of the model's filters, provider errors, logs, rate limits
and results that come only from the Montaro database.

The tests marked with the `db` fixture need MongoDB and run in CI; the others run anywhere.
"""

import json
from typing import Any

import fakeredis
import httpx
import pytest
import respx
from factories import area_factory, trail_factory
from fastapi import FastAPI
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.modules.ai_search.llm import (
    AnthropicClient,
    LLMNotConfiguredError,
    LLMUnavailableError,
    Tool,
    ToolCall,
)
from montaro_api.modules.ai_search.router import configured_llm
from montaro_api.modules.ai_search.schemas import AiFilters, clean_unsupported
from montaro_api.modules.ai_search.service import (
    FILTER_TOOL,
    check_rate_limit,
    extract_filters,
    query_hash,
)
from montaro_api.modules.ai_search.settings import AiSettings, get_ai_settings
from montaro_api.modules.search.service import search_refresh
from structlog.testing import capture_logs

URL = "/api/v1/ai-search"
MESSAGES = "https://api.anthropic.com/v1/messages"
FAKE_KEY = "test-key-not-real"


def settings(**values: Any) -> AiSettings:
    return AiSettings(_env_file=None, **values)  # type: ignore[call-arg]


class FakeLLM:
    """Answers every call with the same tool input, or raises."""

    provider = "anthropic"
    model = "fake-model"

    def __init__(self, answer: dict[str, Any] | Exception) -> None:
        self.answer = answer
        self.prompts: list[str] = []

    async def call_tool(
        self, *, system: str, prompt: str, tool: Tool, max_tokens: int = 2048
    ) -> ToolCall:
        self.prompts.append(prompt)
        if isinstance(self.answer, Exception):
            raise self.answer
        return ToolCall(name=tool.name, input=self.answer, model=self.model)


def use_llm(app: FastAPI, llm: FakeLLM) -> FakeLLM:
    app.dependency_overrides[configured_llm] = lambda: llm
    return llm


def tool_response(filters: dict[str, Any], unsupported: list[str] | None = None) -> dict[str, Any]:
    return {
        "model": "claude-opus-5-5",
        "stop_reason": "tool_use",
        "content": [
            {"type": "thinking", "thinking": "", "signature": "x"},
            {
                "type": "tool_use",
                "id": "toolu_1",
                "name": FILTER_TOOL.name,
                "input": {"filters": filters, "unsupported": unsupported or []},
            },
        ],
    }


# --- validation of the model's filters -------------------------------------------------------


def test_campurile_necunoscute_sunt_eliminate() -> None:
    filters = AiFilters.model_validate(
        {"length_max": 10000, "q": "lac", "bbox": "1,2,3,4", "near": "25,45", "area_id": "x"}
    )
    assert filters.as_dict() == {"activity": "hiking", "length_max": 10000}


def test_valorile_in_afara_intervalelor_sunt_limitate() -> None:
    filters = AiFilters.model_validate(
        {
            "length_min": -500,
            "length_max": 9_000_000,
            "ascent_max": 25_000.4,
            "duration_max": "36000",
            "effort": [0, 2, 2, 5, "3", 1.5],
        }
    )
    assert filters.as_dict() == {
        "activity": "hiking",
        "length_min": 0,
        "length_max": 300_000,
        "ascent_max": 10_000,
        "duration_max": 36000,
        "effort": [2, 3],
    }


def test_valorile_invalide_sunt_eliminate() -> None:
    filters = AiFilters.model_validate(
        {
            "activity": "paragliding",
            "length_max": "zece km",
            "ascent_min": True,
            "sac_max": "T9",
            "marking_shape": ["stripe", "star"],
            "marking_color": "green",
            "loop": "yes",
            "has_hut": "true",
            "has_water": False,
            "sort": "distance",
            "area_name": "x",
            "effort": [7],
        }
    )
    assert filters.as_dict() == {"activity": "hiking", "marking_shape": ["stripe"]}


def test_minimul_peste_maxim_este_eliminat() -> None:
    filters = AiFilters.model_validate({"length_min": 20000, "length_max": 5000})
    assert filters.as_dict() == {"activity": "hiking", "length_max": 5000}


def test_valori_valide_trec() -> None:
    raw = {
        "activity": "mtb",
        "ascent_min": 300,
        "ascent_max": 900,
        "sac_max": "t3",
        "marking_shape": ["cross"],
        "marking_color": ["blue", "red"],
        "loop": False,
        "has_hut": True,
        "has_water": True,
        "sort": "length_asc",
        "area_name": "  Munții   Bucegi ",
    }
    assert AiFilters.model_validate(raw).as_dict() == {
        **raw,
        "sac_max": "T3",
        "marking_color": ["red", "blue"],
        "area_name": "Munții Bucegi",
    }


def test_cerintele_neacoperite_sunt_curatate() -> None:
    assert clean_unsupported(["lac", " lac ", 3, "", "x" * 500]) == ["lac", "x" * 120]
    assert clean_unsupported("lac") == []


# --- the Anthropic client --------------------------------------------------------------------


def test_fara_cheie_clientul_refuza() -> None:
    with pytest.raises(LLMNotConfiguredError):
        AnthropicClient(settings(api_key=None))
    with pytest.raises(LLMNotConfiguredError):
        AnthropicClient(settings(api_key=""))


def test_fara_cheie_dependenta_da_503() -> None:
    with pytest.raises(AppError) as error:
        configured_llm(settings(api_key=None))
    assert (error.value.status, error.value.code) == (503, "provider_not_configured")


def test_setarile_implicite() -> None:
    defaults = settings()
    assert defaults.api_key is None
    assert defaults.timeout_s == 15.0
    assert settings(model="alt-model").model == "alt-model"


@respx.mock
async def test_cererea_catre_anthropic() -> None:
    route = respx.post(MESSAGES).mock(
        return_value=httpx.Response(200, json=tool_response({"length_max": 5000}))
    )
    client = AnthropicClient(settings(api_key=FAKE_KEY, model="claude-opus-5-5"))
    call = await client.call_tool(system="sys", prompt="trasee scurte", tool=FILTER_TOOL)
    assert call.input["filters"] == {"length_max": 5000}
    assert call.model == "claude-opus-5-5"
    request = route.calls.last.request
    assert request.headers["x-api-key"] == FAKE_KEY
    assert request.headers["anthropic-version"] == "2023-06-01"
    body = json.loads(request.content)
    assert body["model"] == "claude-opus-5-5"
    assert body["system"] == "sys"
    assert body["messages"] == [{"role": "user", "content": "trasee scurte"}]
    assert body["tools"][0]["name"] == FILTER_TOOL.name
    assert body["tools"][0]["strict"] is True
    assert body["tool_choice"]["type"] == "auto"
    assert body["output_config"] == {"effort": "low"}


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(500, json={"type": "error"}),
        httpx.Response(429, json={"type": "error"}),
        httpx.Response(401, json={"type": "error"}),
        httpx.Response(200, text="not json"),
        httpx.Response(200, json={"stop_reason": "refusal", "content": []}),
        httpx.Response(200, json={"stop_reason": "end_turn", "content": [{"type": "text"}]}),
        httpx.Response(200, json=[]),
    ],
)
@respx.mock
async def test_raspunsuri_invalide_dau_eroare(response: httpx.Response) -> None:
    respx.post(MESSAGES).mock(return_value=response)
    client = AnthropicClient(settings(api_key=FAKE_KEY))
    with pytest.raises(LLMUnavailableError):
        await client.call_tool(system="s", prompt="p", tool=FILTER_TOOL)


@respx.mock
async def test_timeout_da_eroare() -> None:
    respx.post(MESSAGES).mock(side_effect=httpx.ReadTimeout("slow"))
    client = AnthropicClient(settings(api_key=FAKE_KEY))
    with pytest.raises(LLMUnavailableError):
        await client.call_tool(system="s", prompt="p", tool=FILTER_TOOL)


# --- logs ------------------------------------------------------------------------------------


QUESTION = "Tură secretă lângă casa mea din Brașov, sub 12 km"


async def test_logurile_nu_contin_intrebarea(capsys: pytest.CaptureFixture[str]) -> None:
    llm = FakeLLM({"filters": {"length_max": 12000, "area_name": "Brașov"}, "unsupported": []})
    with capture_logs() as logs:
        extraction = await extract_filters(llm, QUESTION, "ro")
    assert extraction.filters.length_max == 12000
    assert len(logs) == 1
    entry = logs[0]
    assert entry["query_hash"] == query_hash(QUESTION)
    assert entry["filter_keys"] == ["activity", "area_name", "length_max"]
    assert isinstance(entry["duration_ms"], int)
    text = json.dumps(logs, ensure_ascii=False, default=str) + capsys.readouterr().out
    assert QUESTION not in text
    assert "secretă" not in text
    assert "Brașov" not in text


async def test_logurile_erorii_nu_contin_intrebarea() -> None:
    llm = FakeLLM(LLMUnavailableError("http_500"))
    with capture_logs() as logs, pytest.raises(AppError) as error:
        await extract_filters(llm, QUESTION, "ro")
    assert (error.value.status, error.value.code) == (502, "provider_unavailable")
    assert logs[0]["query_hash"] == query_hash(QUESTION)
    assert "secretă" not in json.dumps(logs, ensure_ascii=False, default=str)


# --- rate limits -----------------------------------------------------------------------------


async def test_limita_anonima_5_pe_ora() -> None:
    redis = fakeredis.aioredis.FakeRedis(decode_responses=True)
    for _ in range(5):
        await check_rate_limit(redis, None, "10.0.0.1")
    with pytest.raises(AppError) as error:
        await check_rate_limit(redis, None, "10.0.0.1")
    assert (error.value.status, error.value.code) == (429, "rate_limited")
    assert error.value.headers and "Retry-After" in error.value.headers
    await check_rate_limit(redis, None, "10.0.0.2")  # another IP has its own budget


async def test_limita_utilizator_20_pe_ora() -> None:
    import uuid

    redis = fakeredis.aioredis.FakeRedis(decode_responses=True)
    user = uuid.uuid4()
    for _ in range(20):
        await check_rate_limit(redis, user, "10.0.0.1")
    with pytest.raises(AppError):
        await check_rate_limit(redis, user, "10.0.0.1")
    await check_rate_limit(redis, uuid.uuid4(), "10.0.0.1")


# --- endpoint errors (no database needed) ----------------------------------------------------


async def test_endpoint_fara_cheie_503(app: FastAPI, client: AsyncClient) -> None:
    app.dependency_overrides[get_ai_settings] = lambda: settings(api_key=None)
    response = await client.post(URL, json={"query": "trasee ușoare în Bucegi"})
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "provider_not_configured"


async def test_endpoint_intrebare_prea_scurta(app: FastAPI, client: AsyncClient) -> None:
    llm = use_llm(app, FakeLLM({"filters": {}, "unsupported": []}))
    response = await client.post(URL, json={"query": "  a  "})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "query_too_short"
    response = await client.post(URL, json={"query": "x" * 301})
    assert response.status_code == 422
    assert llm.prompts == []


async def test_endpoint_furnizor_indisponibil_502(app: FastAPI, client: AsyncClient) -> None:
    use_llm(app, FakeLLM(LLMUnavailableError("timeout")))
    response = await client.post(URL, json={"query": "trasee ușoare"})
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "provider_unavailable"


async def test_endpoint_limita_de_rata(app: FastAPI, client: AsyncClient) -> None:
    use_llm(app, FakeLLM(LLMUnavailableError("timeout")))
    codes = [
        (await client.post(URL, json={"query": "trasee ușoare"})).status_code for _ in range(6)
    ]
    assert codes == [502] * 5 + [429]


# --- results from the database (MongoDB, CI) --------------------------------------------------


async def test_rezultatele_vin_din_baza(app: FastAPI, client: AsyncClient, db: Database) -> None:
    bucegi = await area_factory(db, name="Munții Bucegi", kind="massif")
    short = await trail_factory(db, name="Traseu scurt", length_m=4000)
    long = await trail_factory(db, name="Traseu lung", length_m=16000)
    outside = await trail_factory(db, name="Traseu în altă parte", length_m=3000)
    for trail in (short, long):
        await db[m.TRAIL_AREAS].insert_one({"trail_id": trail["_id"], "area_id": bucegi["_id"]})
    await search_refresh(db)
    llm = use_llm(
        app,
        FakeLLM(
            {
                "filters": {
                    "length_max": 5000,
                    "area_name": "Bucegi",
                    "has_water": False,
                    "description": "Cel mai frumos traseu, sigur.",
                },
                "unsupported": ["lac"],
            }
        ),
    )
    response = await client.post(URL, json={"query": "tură scurtă cu lac în Bucegi"})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["filters"] == {
        "activity": "hiking",
        "length_max": 5000,
        "area_name": "Munții Bucegi",
        "area_id": str(bucegi["_id"]),
    }
    assert body["chips"] == [
        {"field": "length_max", "value": 5000},
        {"field": "area_name", "value": "Munții Bucegi"},
    ]
    assert body["unsupported"] == ["lac"]
    assert [item["slug"] for item in body["results"]["items"]] == [short["slug"]]
    assert outside["slug"] not in response.text
    assert "sigur" not in response.text
    assert body["provider"] == "anthropic"
    assert body["model"] == "fake-model"
    assert "tură scurtă cu lac în Bucegi" in llm.prompts[0]


async def test_zona_necunoscuta_intra_la_neacoperite(
    app: FastAPI, client: AsyncClient, db: Database
) -> None:
    trail = await trail_factory(db, length_m=2000)
    await search_refresh(db)
    use_llm(app, FakeLLM({"filters": {"area_name": "Himalaya"}, "unsupported": []}))
    response = await client.post(URL, json={"query": "trasee în Himalaya", "locale": "en"})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["filters"] == {"activity": "hiking"}
    assert body["unsupported"] == ["Himalaya"]
    assert [item["slug"] for item in body["results"]["items"]] == [trail["slug"]]


async def test_fara_trasee_lista_e_goala(app: FastAPI, client: AsyncClient, db: Database) -> None:
    use_llm(app, FakeLLM({"filters": {"activity": "via_ferrata"}, "unsupported": []}))
    response = await client.post(URL, json={"query": "via ferrata"})
    assert response.status_code == 200, response.text
    assert response.json()["results"] == {"items": [], "next_cursor": None}
