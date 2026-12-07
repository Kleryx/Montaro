"""The evaluation set: questions with the filters they should produce, and how to score them.

Used by the CI replay test (recorded responses) and by `ai-eval --live` (the real provider).
Area names are compared as text, before they are resolved against the database.
"""

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import yaml  # type: ignore[import-untyped]  # PyYAML comes with uvicorn[standard]

from montaro_api.modules.ai_search.llm import LLMClient, LLMUnavailableError
from montaro_api.modules.ai_search.schemas import AiFilters
from montaro_api.modules.ai_search.service import FILTER_TOOL, SYSTEM_PROMPT, build_prompt
from montaro_api.modules.search.text import search_normalize

EVAL_DIR = Path(__file__).resolve().parents[3] / "tests" / "modules" / "ai_search" / "eval"
CASES_FILE = EVAL_DIR / "cases.yaml"
RECORDED_FILE = EVAL_DIR / "recorded.json"


@dataclass(frozen=True)
class Case:
    id: str
    locale: str
    query: str
    expected: dict[str, Any]


@dataclass(frozen=True)
class Outcome:
    case: Case
    got: dict[str, Any] | None
    error: str | None = None

    @property
    def passed(self) -> bool:
        return self.got is not None and comparable(self.got) == comparable(self.case.expected)


def load_cases(path: Path = CASES_FILE) -> list[Case]:
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    return [
        Case(
            id=str(item["id"]),
            locale=str(item["locale"]),
            query=str(item["query"]),
            expected=dict(item.get("expected") or {}),
        )
        for item in data["cases"]
    ]


def load_recorded(path: Path = RECORDED_FILE) -> dict[str, Any]:
    data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    return data


def comparable(filters: dict[str, Any]) -> dict[str, Any]:
    """Filters normalised for comparison: default activity, sorted lists, folded area name."""
    result: dict[str, Any] = {"activity": "hiking"}
    for key, value in filters.items():
        if key == "area_id":
            continue
        if key == "area_name" and isinstance(value, str):
            result[key] = search_normalize(value)
        elif isinstance(value, list):
            result[key] = sorted(value)
        else:
            result[key] = value
    return result


async def run_case(llm: LLMClient, case: Case) -> tuple[Outcome, dict[str, Any] | None]:
    """The case's outcome and the raw provider response (for recording)."""
    try:
        call = await llm.call_tool(
            system=SYSTEM_PROMPT, prompt=build_prompt(case.query, case.locale), tool=FILTER_TOOL
        )
    except LLMUnavailableError as exc:
        return Outcome(case, None, str(exc)), None
    raw_filters = call.input.get("filters")
    filters = AiFilters.model_validate(raw_filters if isinstance(raw_filters, dict) else {})
    return Outcome(case, filters.as_dict()), call.raw


def accuracy(outcomes: list[Outcome]) -> tuple[int, int]:
    return sum(o.passed for o in outcomes), len(outcomes)
