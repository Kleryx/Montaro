"""A small language-model client with a provider-neutral interface.

Callers describe one tool (a JSON schema) and get back the arguments the model called it with.
Free text from the model is never used. Other modules (translations, the assistant) reuse
`LLMClient` and `llm_client()`; tests replace the HTTP layer with `respx`.
"""

from dataclasses import dataclass, field
from typing import Any, Protocol

import httpx

from montaro_api.core.http import http_client
from montaro_api.modules.ai_search.settings import AiSettings, get_ai_settings

ANTHROPIC_VERSION = "2023-06-01"
MESSAGES_PATH = "/v1/messages"


class LLMNotConfiguredError(Exception):
    """No API key: the feature is off and callers fall back to the non-AI path."""


class LLMUnavailableError(Exception):
    """The provider did not answer, refused, or answered without calling the tool."""


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    input_schema: dict[str, Any]


@dataclass(frozen=True)
class ToolCall:
    name: str
    input: dict[str, Any]
    model: str
    # The provider's full response body, kept for recording evaluation fixtures.
    raw: dict[str, Any] = field(default_factory=dict, repr=False)


class LLMClient(Protocol):
    provider: str
    model: str

    async def call_tool(
        self, *, system: str, prompt: str, tool: Tool, max_tokens: int = 2048
    ) -> ToolCall: ...


class AnthropicClient:
    """Anthropic Messages API over httpx. Only the prompt text is sent, never user data."""

    provider = "anthropic"

    def __init__(self, settings: AiSettings) -> None:
        if settings.api_key is None or not settings.api_key.get_secret_value():
            raise LLMNotConfiguredError("MONTARO_AI_API_KEY is not set")
        self.settings = settings
        self.model = settings.model
        self._api_key = settings.api_key.get_secret_value()

    def request_body(self, system: str, prompt: str, tool: Tool, max_tokens: int) -> dict[str, Any]:
        body: dict[str, Any] = {
            "model": self.model,
            "max_tokens": max_tokens,
            "system": system,
            "messages": [{"role": "user", "content": prompt}],
            "tools": [
                {
                    "name": tool.name,
                    "description": tool.description,
                    "input_schema": tool.input_schema,
                    "strict": True,
                }
            ],
            # Current models reject a forced tool choice; the system prompt requires the call.
            "tool_choice": {"type": "auto", "disable_parallel_tool_use": True},
        }
        if self.settings.effort:
            body["output_config"] = {"effort": self.settings.effort}
        return body

    async def call_tool(
        self, *, system: str, prompt: str, tool: Tool, max_tokens: int = 2048
    ) -> ToolCall:
        headers = {
            "x-api-key": self._api_key,
            "anthropic-version": ANTHROPIC_VERSION,
        }
        body = self.request_body(system, prompt, tool, max_tokens)
        try:
            async with http_client(
                base_url=self.settings.base_url, timeout=self.settings.timeout_s, headers=headers
            ) as http:
                response = await http.post(MESSAGES_PATH, json=body)
        except httpx.HTTPError as exc:
            raise LLMUnavailableError(type(exc).__name__) from exc
        if response.status_code != httpx.codes.OK:
            raise LLMUnavailableError(f"http_{response.status_code}")
        try:
            data = response.json()
        except ValueError as exc:
            raise LLMUnavailableError("invalid_json") from exc
        return parse_tool_call(data, tool.name, self.model)


def parse_tool_call(data: Any, tool_name: str, default_model: str) -> ToolCall:
    """The tool's arguments from a Messages API response body."""
    if not isinstance(data, dict):
        raise LLMUnavailableError("invalid_response")
    if data.get("stop_reason") == "refusal":
        raise LLMUnavailableError("refusal")
    for block in data.get("content") or []:
        if (
            isinstance(block, dict)
            and block.get("type") == "tool_use"
            and block.get("name") == tool_name
            and isinstance(block.get("input"), dict)
        ):
            model = data.get("model")
            return ToolCall(
                name=tool_name,
                input=block["input"],
                model=model if isinstance(model, str) else default_model,
                raw=data,
            )
    raise LLMUnavailableError("no_tool_call")


def llm_client(settings: AiSettings | None = None) -> LLMClient:
    """The configured client; raises `LLMNotConfiguredError` without an API key."""
    return AnthropicClient(settings or get_ai_settings())
