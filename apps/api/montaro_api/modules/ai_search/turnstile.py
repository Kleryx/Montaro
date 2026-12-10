"""Cloudflare Turnstile for AI search without an account.

The secret key comes from configuration (`MONTARO_AI_TURNSTILE_SECRET_KEY`). Without it the check
is off and only the per-IP daily limit applies; `GET /ai-search/quota` tells the web so, and the
page says the bot protection is not configured.
"""

import httpx

from montaro_api.core.errors import AppError
from montaro_api.core.http import http_client
from montaro_api.modules.ai_search.settings import AiSettings

SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"


async def verify_turnstile(settings: AiSettings, token: str | None, client_ip: str) -> None:
    """Raises `403 captcha_failed` for a missing or rejected token. No-op when not configured."""
    if not settings.turnstile_configured or settings.turnstile_secret_key is None:
        return
    if not token:
        raise AppError("captcha_failed", 403, "The bot check is missing.", {"reason": "missing"})
    form = {"secret": settings.turnstile_secret_key.get_secret_value(), "response": token}
    if client_ip != "unknown":
        form["remoteip"] = client_ip
    try:
        async with http_client(timeout=settings.timeout_s) as http:
            response = await http.post(SITEVERIFY_URL, data=form)
        data = response.json() if response.status_code == httpx.codes.OK else None
    except (httpx.HTTPError, ValueError) as exc:
        raise AppError(
            "provider_unavailable", 503, "The bot check is unavailable; try again."
        ) from exc
    if not isinstance(data, dict):
        raise AppError("provider_unavailable", 503, "The bot check is unavailable; try again.")
    if data.get("success") is not True:
        raise AppError("captcha_failed", 403, "The bot check failed.", {"reason": "rejected"})
