"""Sensitive keys never reach the logs."""

import json

import pytest
from montaro_api.core.logging import configure_logging, get_logger, redact_sensitive


def test_redact_removes_sensitive_keys_at_any_depth() -> None:
    event = {
        "event": "login",
        "email": "ana@exemplu.ro",
        "lat": 45.4,
        "user": {"id": "u1", "Password": "x", "track": {"points": [[25.4, 45.4]], "name": "Omu"}},
        "items": [{"longitude": 25.1, "ok": 1}],
    }
    assert redact_sensitive(None, "info", event) == {
        "event": "login",
        "user": {"id": "u1", "track": {"name": "Omu"}},
        "items": [{"ok": 1}],
    }


def test_rendered_log_line_has_no_email_or_coordinates(capsys: pytest.CaptureFixture[str]) -> None:
    configure_logging()
    get_logger("test").info("position_shared", email="ana@exemplu.ro", lat=45.4, trail="omu")
    line = json.loads(capsys.readouterr().out.strip().splitlines()[-1])
    assert line["event"] == "position_shared"
    assert line["trail"] == "omu"
    assert line["level"] == "info"
    assert "timestamp" in line
    assert "email" not in line and "lat" not in line
    assert "ana@exemplu.ro" not in json.dumps(line)
