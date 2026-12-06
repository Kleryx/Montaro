"""E-mail: outbox capture, templates per locale, explicit failure."""

from pathlib import Path

import pytest
from montaro_api.core import mail
from montaro_api.core.errors import AppError
from montaro_api.core.mail import OutgoingEmail, render_email, send_email


async def test_outbox_captures_messages(outbox: list[OutgoingEmail]) -> None:
    await send_email("ana@exemplu.ro", "Bun venit", "<p>Salut</p>", "Salut")
    assert outbox == [OutgoingEmail("ana@exemplu.ro", "Bun venit", "<p>Salut</p>", "Salut")]


def test_render_email_per_locale(tmp_path: Path) -> None:
    folder = tmp_path / "auth" / "templates" / "email"
    folder.mkdir(parents=True)
    (folder / "welcome.ro.html").write_text("<p>Salut, {{ name }}!</p>")
    (folder / "welcome.ro.txt").write_text("Salut, {{ name }}!")
    (folder / "welcome.en.html").write_text("<p>Hello, {{ name }}!</p>")
    (folder / "welcome.en.txt").write_text("Hello, {{ name }}!")
    html, text = render_email("auth", "welcome", "ro", {"name": "<Ana>"}, modules_dir=tmp_path)
    assert html == "<p>Salut, &lt;Ana&gt;!</p>"
    assert text == "Salut, <Ana>!"
    assert (
        render_email("auth", "welcome", "en", {"name": "Ana"}, modules_dir=tmp_path)[1]
        == "Hello, Ana!"
    )


async def test_smtp_failure_is_reported(monkeypatch: pytest.MonkeyPatch) -> None:
    async def refuse(*args: object, **kwargs: object) -> None:
        raise OSError("connection refused")

    monkeypatch.setattr(mail.aiosmtplib, "send", refuse)
    with pytest.raises(AppError) as exc:
        await mail.SmtpTransport().send(OutgoingEmail("a@b.ro", "s", "<p>h</p>", "t"))
    assert exc.value.code == "provider_unavailable"
