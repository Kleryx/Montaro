"""E-mail over SMTP, with templates per module and locale.

Templates live in `modules/<module>/templates/email/<name>.<locale>.html` and `.txt`.
Sending failures raise `provider_unavailable`; nothing is reported as sent when it was not.
"""

from dataclasses import dataclass
from email.message import EmailMessage
from pathlib import Path
from typing import Any, Protocol

import aiosmtplib
from jinja2 import Environment, FileSystemLoader, StrictUndefined, select_autoescape

from montaro_api.core.config import get_settings
from montaro_api.core.errors import AppError

MODULES_DIR = Path(__file__).resolve().parents[1] / "modules"


@dataclass(frozen=True)
class OutgoingEmail:
    to: str
    subject: str
    html: str
    text: str


class MailTransport(Protocol):
    async def send(self, message: OutgoingEmail) -> None: ...


class SmtpTransport:
    async def send(self, message: OutgoingEmail) -> None:
        settings = get_settings()
        email = EmailMessage()
        email["From"] = settings.mail_from
        email["To"] = message.to
        email["Subject"] = message.subject
        email.set_content(message.text)
        email.add_alternative(message.html, subtype="html")
        try:
            await aiosmtplib.send(
                email,
                hostname=settings.smtp_host,
                port=settings.smtp_port,
                username=settings.smtp_username,
                password=settings.smtp_password,
                start_tls=settings.smtp_start_tls,
                timeout=10,
            )
        except (aiosmtplib.SMTPException, OSError) as exc:
            raise AppError("provider_unavailable", 502, "The e-mail could not be sent.") from exc


_transport: MailTransport = SmtpTransport()


def set_transport(transport: MailTransport) -> MailTransport:
    """Replace the transport (used by the `outbox` test fixture); returns the previous one."""
    global _transport
    previous, _transport = _transport, transport
    return previous


async def send_email(to: str, subject: str, html: str, text: str) -> None:
    await _transport.send(OutgoingEmail(to=to, subject=subject, html=html, text=text))


def render_email(
    module: str, name: str, locale: str, context: dict[str, Any], modules_dir: Path = MODULES_DIR
) -> tuple[str, str]:
    """Render `<name>.<locale>.html` and `.txt` from the module's e-mail templates."""
    env = Environment(
        loader=FileSystemLoader(modules_dir / module / "templates" / "email"),
        autoescape=select_autoescape(["html"]),
        undefined=StrictUndefined,
    )
    html = env.get_template(f"{name}.{locale}.html").render(context)
    text = env.get_template(f"{name}.{locale}.txt").render(context)
    return html, text
