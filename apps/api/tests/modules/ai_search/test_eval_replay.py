"""The evaluation set replayed on recorded model responses: at least 45 of 50 cases must produce
the expected filters. The responses go through the real HTTP client (mocked with respx), the
tool-call parsing and the validation, exactly as in production."""

import json

import httpx
import respx
from montaro_api.modules.ai_search.evaluation import (
    accuracy,
    comparable,
    load_cases,
    load_recorded,
    run_case,
)
from montaro_api.modules.ai_search.llm import AnthropicClient
from montaro_api.modules.ai_search.settings import AiSettings

MESSAGES = "https://api.anthropic.com/v1/messages"
REQUIRED = 45


def test_setul_are_50_de_cazuri_ro_si_en() -> None:
    cases = load_cases()
    assert len(cases) == 50
    assert len({case.id for case in cases}) == 50
    assert {case.locale for case in cases} == {"ro", "en"}
    assert all(3 <= len(case.query) <= 300 for case in cases)
    recorded = load_recorded()["responses"]
    assert set(recorded) == {case.id for case in cases}


def test_comparatia_ignora_diacriticele_si_ordinea() -> None:
    assert comparable({"area_name": "Făgăraș", "effort": [2, 1]}) == comparable(
        {"activity": "hiking", "area_name": "fagaras", "effort": [1, 2], "area_id": "x"}
    )


@respx.mock
async def test_raspunsurile_inregistrate_dau_filtrele_asteptate() -> None:
    recorded = load_recorded()["responses"]
    client = AnthropicClient(AiSettings(_env_file=None, api_key="test-key-not-real"))  # type: ignore[call-arg]
    route = respx.post(MESSAGES)
    outcomes = []
    for case in load_cases():
        route.mock(return_value=httpx.Response(200, json=recorded[case.id]))
        outcome, _ = await run_case(client, case)
        outcomes.append(outcome)
        sent = json.loads(route.calls.last.request.content)
        # Only the question goes to the provider: no user id, location or other personal data.
        assert sent["messages"][0]["content"].endswith(case.query)
        assert set(sent) <= {
            "model", "max_tokens", "system", "messages", "tools", "tool_choice", "output_config",
        }  # fmt: skip
    passed, total = accuracy(outcomes)
    failed = [(o.case.id, o.got, o.error) for o in outcomes if not o.passed]
    assert passed >= REQUIRED, f"{passed}/{total}; failed: {failed}"
