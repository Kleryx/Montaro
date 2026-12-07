"""Structured JSON logs with sensitive keys removed."""

import logging
import re
import sys
from collections.abc import MutableMapping
from typing import Any

import structlog

SENSITIVE_KEYS = frozenset(
    {"password", "token", "email", "lat", "lon", "latitude", "longitude", "points", "geometry"}
)


# Secrets that travel in URL paths (live-share tokens) must not reach the logs.
_PATH_SECRETS = re.compile(r"(/public/live-shares/|/live/)[^/?#]+")


def redact_path(path: str) -> str:
    return _PATH_SECRETS.sub(r"\1[redacted]", path)


def _strip(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: _strip(v) for k, v in value.items() if str(k).lower() not in SENSITIVE_KEYS}
    if isinstance(value, list | tuple):
        return [_strip(v) for v in value]
    return value


def redact_sensitive(
    logger: Any, method_name: str, event_dict: MutableMapping[str, Any]
) -> MutableMapping[str, Any]:
    """structlog processor: drop sensitive keys at any depth."""
    cleaned: MutableMapping[str, Any] = _strip(dict(event_dict))
    if isinstance(cleaned.get("path"), str):
        cleaned["path"] = redact_path(cleaned["path"])
    return cleaned


def configure_logging(level: str = "INFO") -> None:
    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso", utc=True, key="timestamp"),
            structlog.processors.format_exc_info,
            redact_sensitive,
            structlog.processors.JSONRenderer(),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(logging.getLevelName(level)),
        logger_factory=structlog.PrintLoggerFactory(file=sys.stdout),
        cache_logger_on_first_use=False,
    )


def get_logger(name: str | None = None) -> Any:
    return structlog.get_logger(name)
