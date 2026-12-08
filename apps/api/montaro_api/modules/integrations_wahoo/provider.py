"""Wahoo Cloud API provider: OAuth 2.0, workout list, FIT download and webhook (issue #220).

Only the track is imported (FIT parsed by `modules/activities/importers.py`); heart rate and other
health data in the file are ignored there. Wahoo Cloud API access needs Wahoo's approval (#60):
without `MONTARO_INTEGRATIONS_WAHOO_*` the provider is disabled.
"""

import hmac
import json
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlencode, urlsplit

import httpx
from fastapi import Request

from montaro_api.core.http import http_client
from montaro_api.modules.activities.importers import (
    MAX_IMPORT_BYTES,
    parse_fit_file,
)
from montaro_api.modules.integrations.base import (
    ActivityPayload,
    Connection,
    ProviderUnauthorized,
    ProviderUnavailable,
    Tokens,
    WebhookEvent,
)
from montaro_api.modules.integrations_wahoo.settings import WahooSettings, get_wahoo_settings

#: `workout_type_id` of Wahoo -> activity type of Montaro. Anything missing is `other`.
#: The ids come from the Wahoo Cloud API documentation (to be re-checked once access is approved);
#: a mountain bike ride is `bicycle` here and becomes `mtb` from the FIT sub-sport.
WORKOUT_TYPES: dict[int, str] = {
    0: "bicycle",  # BIKING
    1: "running",  # RUNNING
    3: "running",  # RUNNING_TRACK
    4: "running",  # RUNNING_TRAIL
    6: "hiking",  # WALKING
    7: "hiking",  # WALKING_SPEED
    8: "hiking",  # WALKING_NORDIC
    9: "hiking",  # HIKING
    10: "hiking",  # MOUNTAINEERING
}

PAGE_SIZE = 30
MAX_PAGES = 10


def map_workout_type(type_id: Any) -> str:
    return WORKOUT_TYPES.get(type_id, "other") if isinstance(type_id, int) else "other"


def _parse_time(value: Any) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


class WahooProvider:
    name = "wahoo"
    display_name = "Wahoo"
    supports_pkce = False

    def __init__(self, settings: WahooSettings | None = None) -> None:
        self._settings = settings

    @property
    def settings(self) -> WahooSettings:
        return self._settings or get_wahoo_settings()

    def is_configured(self) -> bool:
        s = self.settings
        return bool(s.client_id and s.client_secret)

    # --- OAuth ---------------------------------------------------------------------------

    def authorize_url(self, state: str, code_challenge: str | None, redirect_uri: str) -> str:
        s = self.settings
        query = urlencode(
            {
                "client_id": s.client_id or "",
                "redirect_uri": redirect_uri,
                "response_type": "code",
                "scope": s.scopes,
                "state": state,
            }
        )
        return f"{s.api_url}/oauth/authorize?{query}"

    async def _token_request(self, data: dict[str, str]) -> dict[str, Any]:
        s = self.settings
        form = {"client_id": s.client_id or "", "client_secret": s.client_secret or "", **data}
        try:
            async with http_client() as client:
                response = await client.post(f"{s.api_url}/oauth/token", data=form)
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
    def _tokens(body: dict[str, Any], external_user_id: str | None) -> Tokens:
        expires_in = body.get("expires_in")
        expires_at = (
            datetime.now(UTC) + timedelta(seconds=int(expires_in))
            if isinstance(expires_in, int | float)
            else None
        )
        scope = body.get("scope")
        return Tokens(
            access_token=str(body["access_token"]),
            refresh_token=body.get("refresh_token"),
            expires_at=expires_at,
            external_user_id=external_user_id,
            scopes=tuple(scope.split()) if isinstance(scope, str) else (),
        )

    async def _get(self, access_token: str, path: str, **params: Any) -> Any:
        try:
            async with http_client() as client:
                response = await client.get(
                    f"{self.settings.api_url}{path}",
                    params=params,
                    headers={"Authorization": f"Bearer {access_token}"},
                )
        except httpx.HTTPError as exc:
            raise ProviderUnavailable from exc
        if response.status_code == 401:
            raise ProviderUnauthorized
        if response.status_code >= 400:
            raise ProviderUnavailable
        try:
            return response.json()
        except ValueError as exc:
            raise ProviderUnavailable from exc

    async def exchange_code(self, code: str, verifier: str | None, redirect_uri: str) -> Tokens:
        body = await self._token_request(
            {"grant_type": "authorization_code", "code": code, "redirect_uri": redirect_uri}
        )
        user = await self._get(str(body["access_token"]), "/v1/user")
        user_id = user.get("id") if isinstance(user, dict) else None
        if user_id is None:
            raise ProviderUnavailable
        return self._tokens(body, str(user_id))

    async def refresh(self, tokens: Tokens) -> Tokens:
        if not tokens.refresh_token:
            raise ProviderUnauthorized
        body = await self._token_request(
            {"grant_type": "refresh_token", "refresh_token": tokens.refresh_token}
        )
        return self._tokens(body, tokens.external_user_id)

    async def revoke(self, tokens: Tokens) -> None:
        """Deauthorizes the application for the user (`DELETE /v1/permissions`)."""
        try:
            async with http_client() as client:
                await client.delete(
                    f"{self.settings.api_url}/v1/permissions",
                    headers={"Authorization": f"Bearer {tokens.access_token}"},
                )
        except httpx.HTTPError as exc:
            raise ProviderUnavailable from exc

    # --- activities ----------------------------------------------------------------------

    async def list_new_activities(self, conn: Connection, since: datetime | None) -> list[str]:
        found: list[tuple[datetime, str]] = []
        for page in range(1, MAX_PAGES + 1):
            body = await self._get(
                conn.tokens.access_token, "/v1/workouts", page=page, per_page=PAGE_SIZE
            )
            workouts = body.get("workouts") if isinstance(body, dict) else None
            if not isinstance(workouts, list) or not workouts:
                break
            for item in workouts:
                if not isinstance(item, dict) or item.get("id") is None:
                    continue
                started = _parse_time(item.get("starts"))
                if started is not None and since is not None and started <= since:
                    continue
                found.append((started or datetime.min.replace(tzinfo=UTC), str(item["id"])))
            if len(workouts) < PAGE_SIZE:
                break
        found.sort(key=lambda pair: pair[0], reverse=True)
        return [external_id for _, external_id in found]

    async def fetch_activity(self, conn: Connection, external_id: str) -> ActivityPayload:
        token = conn.tokens.access_token
        workout = await self._get(token, f"/v1/workouts/{external_id}")
        if not isinstance(workout, dict):
            raise ProviderUnavailable
        summary = await self._get(token, f"/v1/workouts/{external_id}/workout_summary")
        file_url = (
            ((summary.get("file") or {}).get("url") if isinstance(summary, dict) else None) or None
        )
        if not isinstance(file_url, str) or urlsplit(file_url).scheme != "https":
            raise ProviderUnavailable  # no FIT file (e.g. an indoor workout): nothing to import
        data = await self._download(file_url)
        track = parse_fit_file(data)
        started = _parse_time(workout.get("starts"))
        if started is None and track.points:
            started = datetime.fromtimestamp(track.points[0][3] / 1000, UTC)
        if started is None:
            raise ProviderUnavailable
        activity_type = map_workout_type(workout.get("workout_type_id"))
        if activity_type == "bicycle" and track.type == "mtb":
            activity_type = "mtb"
        name = workout.get("name") or track.name or "Wahoo"
        return ActivityPayload(
            external_id=external_id,
            type=activity_type,
            name=str(name)[:120],
            started_at=started,
            points=list(track.points),
        )

    async def _download(self, url: str) -> bytes:
        """The FIT file is on a signed URL: the bearer token is not sent there."""
        try:
            async with http_client(timeout=30.0) as client:
                response = await client.get(url)
        except httpx.HTTPError as exc:
            raise ProviderUnavailable from exc
        if response.status_code >= 400 or len(response.content) > MAX_IMPORT_BYTES:
            raise ProviderUnavailable
        return response.content

    # --- webhook -------------------------------------------------------------------------

    async def verify_webhook(self, request: Request) -> bool:
        """Wahoo puts a shared `webhook_token` in the body (no signature header)."""
        expected = self.settings.webhook_token
        if not expected:
            return False
        try:
            body = json.loads(await request.body())
        except ValueError:
            return False
        sent = body.get("webhook_token") if isinstance(body, dict) else None
        return isinstance(sent, str) and hmac.compare_digest(sent.encode(), expected.encode())

    def parse_webhook(self, body: bytes) -> list[WebhookEvent]:
        try:
            payload = json.loads(body)
        except ValueError:
            return []
        if not isinstance(payload, dict) or payload.get("event_type") != "workout_summary":
            return []
        user = payload.get("user")
        summary = payload.get("workout_summary")
        workout = payload.get("workout")
        user_id = user.get("id") if isinstance(user, dict) else None
        workout_id = (
            summary.get("workout_id") if isinstance(summary, dict) else None
        ) or (workout.get("id") if isinstance(workout, dict) else None)
        if user_id is None or workout_id is None:
            return []
        return [WebhookEvent(external_user_id=str(user_id), external_id=str(workout_id))]


PROVIDER = WahooProvider()
