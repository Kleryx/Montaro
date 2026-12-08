"""Error tracking with the Sentry SDK (compatible with GlitchTip).

Active only when `SENTRY_DSN` is set. `scrub_event` is the `before_send` hook: it removes request
bodies, cookies, auth headers, query strings, user data, e-mail addresses and coordinates before
anything leaves the server.
"""

import os
import re
from typing import Any

import sentry_sdk

from montaro_api.core.config import get_settings

REDACTED = "[Filtered]"
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
COORDINATE_PAIR_RE = re.compile(r"-?\d{1,3}\.\d{3,}\s*[,;]\s*-?\d{1,3}\.\d{3,}")
SENSITIVE_KEYS = frozenset(
    {
        "email", "e-mail", "password", "token", "secret", "authorization", "cookie", "set-cookie",
        "x-csrf-token", "ip_address", "lat", "lon", "lng", "latitude", "longitude", "coordinates",
        "coords", "location", "geometry", "geom", "bbox", "point", "position",
    }
)  # fmt: skip


def _scrub_string(value: str) -> str:
    return COORDINATE_PAIR_RE.sub(REDACTED, EMAIL_RE.sub(REDACTED, value))


def _scrub(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            key: REDACTED if str(key).lower() in SENSITIVE_KEYS else _scrub(item)
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [_scrub(item) for item in value]
    if isinstance(value, tuple):
        return tuple(_scrub(item) for item in value)
    if isinstance(value, str):
        return _scrub_string(value)
    return value


def scrub_event(event: dict[str, Any], hint: dict[str, Any] | None = None) -> dict[str, Any]:
    """`before_send` hook: returns the event without personal data."""
    request = event.get("request")
    if isinstance(request, dict):
        for key in ("data", "cookies", "query_string", "env", "headers"):
            request.pop(key, None)
        url = request.get("url")
        if isinstance(url, str):
            request["url"] = url.split("?", 1)[0]
    event.pop("user", None)
    event.pop("server_name", None)
    return _scrub(event)  # type: ignore[no-any-return]


def scrub_breadcrumb(crumb: dict[str, Any], hint: dict[str, Any] | None = None) -> dict[str, Any]:
    """`before_breadcrumb` hook: breadcrumb data (URLs, queries) is dropped."""
    crumb.pop("data", None)
    return _scrub(crumb)  # type: ignore[no-any-return]


def init_error_tracking(dsn: str | None = None) -> bool:
    """Starts Sentry when a DSN is configured; returns whether it is active."""
    dsn = dsn if dsn is not None else os.environ.get("SENTRY_DSN")
    if not dsn:
        return False
    settings = get_settings()
    options: dict[str, Any] = dict(
        dsn=dsn,
        environment=settings.montaro_env,
        release=settings.montaro_git_sha,
        # Nothing personal is collected by the SDK itself; `scrub_event` is the second barrier.
        data_collection={
            "user_info": False,
            "cookies": {"mode": "off"},
            "http_headers": {"request": {"mode": "off"}},
            "http_bodies": [],
            "url_query_params": {"mode": "off"},
            "database_query_data": False,
            "stack_frame_variables": False,
        },
        max_request_body_size="never",
        traces_sample_rate=0.0,
        before_send=scrub_event,
        before_breadcrumb=scrub_breadcrumb,
    )
    sentry_sdk.init(**options)
    return True
