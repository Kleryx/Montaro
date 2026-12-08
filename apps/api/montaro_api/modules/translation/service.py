"""Machine translation of visible user text, cached per (target, language, text hash).

The model is asked to translate only; its answer is a tool call carrying the text, never free
text. The original is never replaced: the caller shows the translation next to it.
"""

import hashlib
import re
import uuid
from datetime import UTC, datetime

from pymongo.errors import DuplicateKeyError

from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.ai_search.llm import LLMClient, LLMUnavailableError, Tool
from montaro_api.modules.reviews.schema import REVIEWS
from montaro_api.modules.trail_qa.schema import ANSWERS, QUESTIONS
from montaro_api.modules.trail_reports.schema import TRAIL_REPORTS
from montaro_api.modules.translation.schema import TRANSLATIONS

LIMIT_PER_HOUR = 30
WINDOW_S = 3600
SOURCES = {
    "review": REVIEWS,
    "report": TRAIL_REPORTS,
    "question": QUESTIONS,
    "answer": ANSWERS,
}
LANGUAGE_NAMES = {"ro": "Romanian", "en": "English"}
RO_LETTERS = set("ăâîșțşţĂÂÎȘȚŞŢ")
RO_WORDS = {"și", "este", "pe", "la", "care", "din", "nu"}
_WORD = re.compile(r"[^\W\d_]+", re.UNICODE)

SYSTEM = (
    "You are a translation engine. Translate only the text given, without adding, explaining or "
    "omitting anything. Keep names, numbers and line breaks. Return the result by calling the "
    "tool `translation`; never answer in free text."
)
TRANSLATION_TOOL = Tool(
    name="translation",
    description="The translated text, and nothing else.",
    input_schema={
        "type": "object",
        "properties": {"text": {"type": "string"}},
        "required": ["text"],
        "additionalProperties": False,
    },
)


def is_romanian(text: str) -> bool:
    """Romanian when it has two letters from `ăâîșț` (either cedilla form) or two common words."""
    if sum(1 for c in text if c in RO_LETTERS) >= 2:
        return True
    return sum(1 for w in _WORD.findall(text.lower()) if w in RO_WORDS) >= 2


def text_hash(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def _invalid_target() -> AppError:
    return AppError("invalid_target", 422, "The text to translate does not exist.")


async def source_text(db: Database, target_type: str, target_id: uuid.UUID) -> str:
    """The text of a visible review, report, question or answer; `invalid_target` otherwise."""
    doc: Document | None = await db[SOURCES[target_type]].find_one(
        {"_id": target_id, "status": "visible"}, {"text": 1}
    )
    if doc is None:
        raise _invalid_target()
    text = doc.get("text")
    return text.strip() if isinstance(text, str) else ""


def check_needed(text: str, to: str) -> None:
    if not text or is_romanian(text) == (to == "ro"):
        raise AppError(
            "translation_not_needed", 422, "The text is empty or already in the requested language."
        )


async def translate(
    db: Database, llm: LLMClient | None, target_type: str, target_id: uuid.UUID, to: str
) -> tuple[str, str, bool]:
    """`(text, provider, cached)`. A cached translation needs no provider."""
    text = await source_text(db, target_type, target_id)
    check_needed(text, to)
    key = {
        "target_type": target_type,
        "target_id": target_id,
        "lang": to,
        "text_hash": text_hash(text),
    }
    cached: Document | None = await db[TRANSLATIONS].find_one(key)
    if cached is not None:
        return cached["text"], cached["provider"], True
    if llm is None:
        raise AppError(
            "provider_not_configured", 503, "Translation is not configured on this server."
        )
    prompt = f"Translate to {LANGUAGE_NAMES[to]}:\n\n{text}"
    try:
        call = await llm.call_tool(
            system=SYSTEM, prompt=prompt, tool=TRANSLATION_TOOL, max_tokens=4096
        )
    except LLMUnavailableError as exc:
        raise AppError(
            "provider_unavailable", 502, "The translation service did not answer."
        ) from exc
    translated = call.input.get("text")
    if not isinstance(translated, str) or not translated.strip():
        raise AppError("provider_unavailable", 502, "The translation service did not answer.")
    translated = translated.strip()
    try:
        await db[TRANSLATIONS].insert_one(
            {
                "_id": uuid.uuid4(),
                **key,
                "text": translated,
                "provider": llm.provider,
                "created_at": datetime.now(UTC),
            }
        )
    except DuplicateKeyError:
        pass  # a concurrent request stored the same translation first
    return translated, llm.provider, False
