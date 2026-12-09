"""Suunto provider (official Suunto API for partners): OAuth 2.0, notification webhook for new
workouts, and the FIT file of a workout.

No heart-rate or sleep data is read: the FIT file goes through `parse_fit_file`
(`modules/activities/importers.py`), which keeps only position, elevation and time.

Written from the publicly described flow; the points to verify against the documentation
received at approval (#60) are listed in the pull request: the OAuth addresses, how the
subscription key and the webhook secret are sent, the workout list and FIT export paths, and
the shape of the notification body.
"""

import base64
import hmac
import json
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import Request

from montaro_api.core.http import http_client
from montaro_api.modules.activities.importers import MAX_IMPORT_BYTES, parse_fit_file
from montaro_api.modules.integrations.base import (
    ActivityPayload,
    Connection,
    ProviderUnauthorized,
    ProviderUnavailable,
    Tokens,
    WebhookEvent,
)
from montaro_api.modules.integrations_suunto.activity_types import activity_type
from montaro_api.modules.integrations_suunto.settings import SuuntoSettings, get_suunto_settings

WORKOUTS_PATH = "/v2/workouts"
WORKOUT_PATH = "/v2/workouts/{id}"
FIT_PATH = "/v2/workout/exportFit/{id}"
#: Workouts listed on a first sync (no earlier import).
LIST_WINDOW = timedelta(days=30)
LIST_LIMIT = 100


def secret_matches(candidate: str | None, expected: str | None) -> bool:
    """Constant-time comparison; false when either side is missing."""
    if not expected or not candidate:
        return False
    return hmac.compare_digest(candidate.strip().encode(), expected.encode())


def parse_notification(body: bytes) -> list[WebhookEvent]:
    """One event per new workout; anything else in the body is ignored."""
    try:
        payload = json.loads(body)
    except ValueError:
        return []
    items = payload if isinstance(payload, list) else [payload]
    events: list[WebhookEvent] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        user = item.get("username") or item.get("userId")
        workout = item.get("workoutid") or item.get("workoutId") or item.get("workoutKey")
        if not user or not workout:
            continue
        events.append(WebhookEvent(external_user_id=str(user), external_id=str(workout)))
    return events


class SuuntoProvider:
    name = "suunto"
    display_name = "Suunto"
    supports_pkce = False

    def __init__(self, settings: SuuntoSettings | None = None) -> None:
        self._settings = settings

    @property
    def settings(self) -> SuuntoSettings:
        return self._settings or get_suunto_settings()

    def is_configured(self) -> bool:
        s = self.settings
        return bool(s.client_id and s.client_secret and s.subscription_key)

    # --- OAuth ---------------------------------------------------------------------------

    def authorize_url(self, state: str, code_challenge: str | None, redirect_uri: str) -> str:
        s = self.settings
        params = {
            "client_id": s.client_id or "",
            "response_type": "code",
            "redirect_uri": redirect_uri,
            "state": state,
        }
        return f"{s.authorize_url}?{urlencode(params)}"

    def _basic(self) -> str:
        s = self.settings
        raw = f"{s.client_id or ''}:{s.client_secret or ''}".encode()
        return "Basic " + base64.b64encode(raw).decode()

    def _api_headers(self, access_token: str) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {access_token}",
            "Ocp-Apim-Subscription-Key": self.settings.subscription_key or "",
        }

    async def _token_request(self, data: dict[str, str]) -> dict[str, Any]:
        try:
            async with http_client() as client:
                response = await client.post(
                    self.settings.token_url, data=data, headers={"Authorization": self._basic()}
                )
        except httpx.HTTPError as exc:
            raise ProviderUnavailable from exc
        if response.status_code in (400, 401, 403):
            raise ProviderUnauthorized
        if response.status_code >= 400:
            raise ProviderUnavailable
        try:
            body = response.json()
        except ValueError as exc:
            raise ProviderUnavailable from exc
        if not isinstance(body, dict) or not body.get("access_token"):
            raise ProviderUnavailable
        return body

    @staticmethod
    def _tokens(body: dict[str, Any], fallback_user: str | None) -> Tokens:
        expires_in = body.get("expires_in")
        expires_at = (
            datetime.now(UTC) + timedelta(seconds=int(expires_in))
            if isinstance(expires_in, int | float)
            else None
        )
        user = body.get("user")
        scope = body.get("scope")
        return Tokens(
            access_token=str(body["access_token"]),
            refresh_token=body.get("refresh_token"),
            expires_at=expires_at,
            external_user_id=str(user) if user else fallback_user,
            scopes=tuple(scope.split()) if isinstance(scope, str) else (),
        )

    async def exchange_code(self, code: str, verifier: str | None, redirect_uri: str) -> Tokens:
        body = await self._token_request(
            {"grant_type": "authorization_code", "code": code, "redirect_uri": redirect_uri}
        )
        tokens = self._tokens(body, None)
        if not tokens.external_user_id:
            raise ProviderUnavailable  # the token answer carries the Suunto user name
        return tokens

    async def refresh(self, tokens: Tokens) -> Tokens:
        if not tokens.refresh_token:
            raise ProviderUnauthorized
        body = await self._token_request(
            {"grant_type": "refresh_token", "refresh_token": tokens.refresh_token}
        )
        return self._tokens(body, tokens.external_user_id)

    async def revoke(self, tokens: Tokens) -> None:
        """Suunto has no token revocation call: the connection is only dropped locally."""
        return None

    # --- activities ----------------------------------------------------------------------

    async def _get(self, conn: Connection, path: str, **params: Any) -> httpx.Response:
        try:
            async with http_client(timeout=30.0) as client:
                response = await client.get(
                    f"{self.settings.api_url}{path}",
                    params=params,
                    headers=self._api_headers(conn.tokens.access_token),
                )
        except httpx.HTTPError as exc:
            raise ProviderUnavailable from exc
        if response.status_code in (401, 403):
            raise ProviderUnauthorized
        if response.status_code >= 400:
            raise ProviderUnavailable
        return response

    async def list_new_activities(self, conn: Connection, since: datetime | None) -> list[str]:
        start = since or (datetime.now(UTC) - LIST_WINDOW)
        response = await self._get(
            conn, WORKOUTS_PATH, since=int(start.timestamp() * 1000), limit=LIST_LIMIT
        )
        try:
            body = response.json()
        except ValueError as exc:
            raise ProviderUnavailable from exc
        items = body.get("payload") if isinstance(body, dict) else body
        if not isinstance(items, list):
            return []
        ids: list[str] = []
        for item in items:
            key = item.get("workoutKey") or item.get("workoutId") if isinstance(item, dict) else None
            if key:
                ids.append(str(key))
        return ids

    async def _info(self, conn: Connection, external_id: str) -> dict[str, Any]:
        """The workout's description; its absence only costs the type and the name."""
        try:
            response = await self._get(conn, WORKOUT_PATH.format(id=external_id))
            body = response.json()
        except (ProviderUnavailable, ValueError):
            return {}
        info = body.get("payload") if isinstance(body, dict) else None
        return info if isinstance(info, dict) else {}

    async def fetch_activity(self, conn: Connection, external_id: str) -> ActivityPayload:
        response = await self._get(conn, FIT_PATH.format(id=external_id))
        if not response.content or len(response.content) > MAX_IMPORT_BYTES:
            raise ProviderUnavailable
        track = parse_fit_file(response.content)
        if not track.points:
            raise ProviderUnavailable
        info = await self._info(conn, external_id)
        kind = activity_type(info.get("activityId"), info.get("activityName"))
        if kind == "other":
            kind = track.type
        started = datetime.fromtimestamp(track.points[0][3] / 1000, UTC)
        name = str(info.get("activityName") or track.name or "Suunto").replace("_", " ")
        return ActivityPayload(
            external_id=external_id,
            type=kind,
            name=name.strip().capitalize()[:120] or "Suunto",
            started_at=started,
            points=list(track.points),
        )

    # --- webhook -------------------------------------------------------------------------

    async def verify_webhook(self, request: Request) -> bool:
        return secret_matches(request.headers.get("Authorization"), self.settings.webhook_secret)

    def parse_webhook(self, body: bytes) -> list[WebhookEvent]:
        return parse_notification(body)


PROVIDER = SuuntoProvider()
