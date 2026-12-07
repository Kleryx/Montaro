"""Error tracking: inactive without a DSN, and `before_send` removes personal data."""

from typing import Any

import pytest
import sentry_sdk
from montaro_api.core import errors_tracking
from montaro_api.core.errors_tracking import REDACTED, init_error_tracking, scrub_event


def fake_event() -> dict[str, Any]:
    return {
        "message": "failed for ana@example.com near 45.41890, 25.53410",
        "user": {"id": "u1", "email": "ana@example.com", "ip_address": "203.0.113.7"},
        "server_name": "host-1",
        "request": {
            "url": "https://api.example.com/api/v1/trails?lat=45.4&lon=25.5",
            "method": "POST",
            "query_string": "lat=45.4&lon=25.5",
            "cookies": {"montaro_session": "abc"},
            "headers": {"Cookie": "montaro_session=abc", "Authorization": "Bearer x"},
            "data": {"email": "ana@example.com", "password": "hunter2"},
        },
        "extra": {
            "latitude": 45.4189,
            "nested": {"coordinates": [25.5341, 45.4189], "note": "write to bob@example.org"},
            "list": ["ok", "mail me: cineva@example.ro"],
        },
        "exception": {"values": [{"type": "ValueError", "value": "bad email x@y.com"}]},
    }


def test_before_send_removes_sensitive_fields() -> None:
    event = scrub_event(fake_event())
    request = event["request"]
    for key in ("data", "cookies", "query_string", "headers"):
        assert key not in request
    assert request["url"] == "https://api.example.com/api/v1/trails"
    assert request["method"] == "POST"
    assert "user" not in event and "server_name" not in event
    assert event["extra"]["latitude"] == REDACTED
    assert event["extra"]["nested"]["coordinates"] == REDACTED
    assert event["extra"]["nested"]["note"] == f"write to {REDACTED}"
    assert event["extra"]["list"] == ["ok", f"mail me: {REDACTED}"]
    assert event["message"] == f"failed for {REDACTED} near {REDACTED}"
    assert event["exception"]["values"][0]["value"] == f"bad email {REDACTED}"


def test_serialized_event_has_no_personal_data() -> None:
    text = str(scrub_event(fake_event()))
    for leaked in ("ana@example.com", "hunter2", "montaro_session", "203.0.113.7", "45.4189"):
        assert leaked not in text


def test_breadcrumb_data_is_dropped() -> None:
    crumb = {"category": "httplib", "message": "GET for a@b.ro", "data": {"url": "/x?lat=1.5"}}
    cleaned = errors_tracking.scrub_breadcrumb(crumb)
    assert "data" not in cleaned
    assert cleaned["message"] == f"GET for {REDACTED}"


def test_inactive_without_dsn(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    assert init_error_tracking() is False
    assert init_error_tracking("") is False


def test_active_with_dsn_uses_the_scrubbing_hooks(monkeypatch: pytest.MonkeyPatch) -> None:
    captured: dict[str, Any] = {}
    monkeypatch.setattr(sentry_sdk, "init", lambda **kwargs: captured.update(kwargs))
    assert init_error_tracking("https://public@glitchtip.invalid/1") is True
    assert captured["before_send"] is scrub_event
    collection = captured["data_collection"]
    assert collection["user_info"] is False
    assert collection["http_bodies"] == []
    assert collection["stack_frame_variables"] is False
    assert collection["cookies"] == {"mode": "off"}
    assert captured["max_request_body_size"] == "never"


def test_real_init_accepts_the_options(monkeypatch: pytest.MonkeyPatch) -> None:
    """The options are valid for the installed SDK (no network: the DSN host is `.invalid`)."""
    try:
        assert init_error_tracking("https://public@glitchtip.invalid/1") is True
        options = sentry_sdk.get_client().options
        assert options["before_send"] is scrub_event
        assert options["max_request_body_size"] == "never"
    finally:
        sentry_sdk.get_client().close()
        sentry_sdk.init()
