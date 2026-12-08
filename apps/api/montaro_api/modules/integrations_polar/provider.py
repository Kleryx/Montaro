"""Polar AccessLink (official API, https://www.polar.com/accesslink-api/): OAuth 2.0, user
registration, new-exercise webhook and the FIT (or GPX) file of an exercise.

No heart-rate or sleep data is read: the file goes through the parsers of the file import
(#169), which keep only position, elevation and time.
"""

import hashlib
import hmac
import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import Request

from montaro_api.core.http import http_client
from montaro_api.modules.activities.importers import ImportedTrack, parse_fit_file, parse_gpx_file
from montaro_api.modules.integrations.base import (
    ActivityPayload,
    Connection,
    ProviderUnauthorized,
    ProviderUnavailable,
    Tokens,
    WebhookEvent,
)
from montaro_api.modules.integrations_polar.settings import PolarSettings, get_polar_settings
from montaro_api.modules.integrations_polar.sports import activity_type

SCOPE = "accesslink.read_all"
SIGNATURE_HEADER = "Polar-Webhook-Signature"
#: AccessLink lists the exercises of the last 30 days.
LIST_WINDOW = timedelta(days=30)


def _settings() -> PolarSettings:
    return get_polar_settings()


def _check(response: httpx.Response) -> httpx.Response:
    if response.status_code in (401, 403):
        raise ProviderUnauthorized
    if response.status_code >= 400 and response.status_code != 404:
        raise ProviderUnavailable(f"polar answered {response.status_code}")
    return response


def _parse_time(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


class PolarProvider:
    name = "polar"
    display_name = "Polar"
    supports_pkce = False

    def is_configured(self) -> bool:
        settings = _settings()
        return bool(settings.client_id and settings.client_secret)

    def authorize_url(self, state: str, code_challenge: str | None, redirect_uri: str) -> str:
        settings = _settings()
        query = urlencode(
            {
                "response_type": "code",
                "client_id": settings.client_id or "",
                "redirect_uri": redirect_uri,
                "scope": SCOPE,
                "state": state,
            }
        )
        return f"{settings.authorize_url}?{query}"

    def _basic(self) -> httpx.BasicAuth:
        settings = _settings()
        return httpx.BasicAuth(settings.client_id or "", settings.client_secret or "")

    async def exchange_code(self, code: str, verifier: str | None, redirect_uri: str) -> Tokens:
        settings = _settings()
        async with http_client() as client:
            response = await client.post(
                settings.token_url,
                auth=self._basic(),
                headers={"Accept": "application/json"},
                data={"grant_type": "authorization_code", "code": code, "redirect_uri": redirect_uri},
            )
            if response.status_code in (400, 401, 403):
                raise ProviderUnauthorized
            _check(response)
            body: dict[str, Any] = response.json()
            access_token = str(body["access_token"])
            polar_id = str(body["x_user_id"])
            # AccessLink needs the user registered before any data call; `409` = already.
            registered = await client.post(
                f"{settings.api_url}/users",
                headers={"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
                json={"member-id": uuid.uuid4().hex},
            )
            if registered.status_code != 409:
                _check(registered)
        return Tokens(
            access_token=access_token,
            refresh_token=None,
            expires_at=None,  # AccessLink tokens do not expire and have no refresh token
            external_user_id=polar_id,
            scopes=(SCOPE,),
        )

    async def refresh(self, tokens: Tokens) -> Tokens:
        return tokens  # tokens never expire (the framework never calls this)

    async def revoke(self, tokens: Tokens) -> None:
        """Deletes the user's registration at AccessLink."""
        settings = _settings()
        async with http_client() as client:
            response = await client.delete(
                f"{settings.api_url}/users/{tokens.external_user_id}",
                headers={"Authorization": f"Bearer {tokens.access_token}"},
            )
        if response.status_code not in (204, 404):
            _check(response)

    async def _get(self, conn: Connection, path: str) -> httpx.Response:
        settings = _settings()
        async with http_client() as client:
            response = await client.get(
                f"{settings.api_url}{path}",
                headers={
                    "Authorization": f"Bearer {conn.tokens.access_token}",
                    "Accept": "application/json",
                },
            )
        return _check(response)

    async def list_new_activities(self, conn: Connection, since: datetime | None) -> list[str]:
        response = await self._get(conn, "/exercises")
        if response.status_code == 404:
            return []
        floor = datetime.now(UTC) - LIST_WINDOW
        ids: list[str] = []
        for item in response.json():
            started = _parse_time(item.get("start_time_utc") or item.get("start_time"))
            if since is not None and started is not None and started < since:
                continue
            if started is not None and started < floor:
                continue
            ids.append(str(item["id"]))
        return ids

    async def fetch_activity(self, conn: Connection, external_id: str) -> ActivityPayload:
        info_response = await self._get(conn, f"/exercises/{external_id}")
        if info_response.status_code == 404:
            raise ProviderUnavailable("exercise not found")
        info: dict[str, Any] = info_response.json()
        track = await self._track(conn, external_id)
        sport = info.get("sport")
        kind = activity_type(sport)
        if kind == "other":
            kind = track.type
        started = datetime.fromtimestamp(track.points[0][3] / 1000, UTC)
        detail = info.get("detailed_sport_info") or sport or "Polar"
        name = str(detail).replace("_", " ").strip().capitalize()
        return ActivityPayload(
            external_id=external_id,
            type=kind,
            name=name,
            started_at=started,
            points=list(track.points),
        )

    async def _track(self, conn: Connection, external_id: str) -> ImportedTrack:
        """The FIT file of the exercise, or its GPX when there is no FIT."""
        fit = await self._get(conn, f"/exercises/{external_id}/fit")
        if fit.status_code == 200 and fit.content:
            return parse_fit_file(fit.content)
        gpx = await self._get(conn, f"/exercises/{external_id}/gpx")
        if gpx.status_code == 200 and gpx.content:
            return parse_gpx_file(gpx.content)
        raise ProviderUnavailable("exercise has no route")

    async def verify_webhook(self, request: Request) -> bool:
        secret = _settings().webhook_secret
        signature = request.headers.get(SIGNATURE_HEADER)
        if not secret or not signature:
            return False
        digest = hmac.new(secret.encode(), await request.body(), hashlib.sha256).hexdigest()
        return hmac.compare_digest(digest, signature.strip().lower())

    def parse_webhook(self, body: bytes) -> list[WebhookEvent]:
        """`EXERCISE` events only (`PING` and the other kinds are acknowledged and dropped)."""
        try:
            payload = json.loads(body)
        except ValueError:
            return []
        if not isinstance(payload, dict) or payload.get("event") != "EXERCISE":
            return []
        user_id, entity_id = payload.get("user_id"), payload.get("entity_id")
        if user_id is None or not entity_id:
            return []
        return [WebhookEvent(external_user_id=str(user_id), external_id=str(entity_id))]


PROVIDER = PolarProvider()
