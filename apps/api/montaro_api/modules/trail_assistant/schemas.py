"""Request and response models of the trail assistant, and the model's tool schema."""

from typing import Any, Literal, get_args

from pydantic import BaseModel

MIN_QUESTION = 5
MAX_QUESTION = 300
MAX_ANSWER = 800

Locale = Literal["ro", "en"]
FactField = Literal["trail", "elevation", "steepest", "pois"]
FACT_FIELDS: tuple[str, ...] = get_args(FactField)


class AskRequest(BaseModel):
    question: str
    locale: Locale = "ro"


class AskResponse(BaseModel):
    answer: str
    used_fields: list[FactField]
    refused: bool


ANSWER_TOOL_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": ["answer", "used_fields"],
    "properties": {
        "answer": {"type": "string", "description": "The answer, or the exact refusal sentence."},
        "used_fields": {
            "type": "array",
            "items": {"type": "string", "enum": list(FACT_FIELDS)},
            "description": "The fact groups the answer is based on; empty for a refusal.",
        },
    },
}
