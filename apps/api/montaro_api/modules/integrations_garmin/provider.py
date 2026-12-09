"""Garmin Connect provider: OAuth 2.0 (PKCE) and the "ping/pull" import of activity files.

Flow: Garmin sends a ping notification with a `callbackURL` for each new activity file; the job
downloads the FIT file from that address with the user's access token and `parse_fit_file`
(`modules/activities/importers.py`) turns it into a track. Heart rate and other health data in
the file are ignored there. The ping is not signed: the address registered with Garmin carries a
shared secret (`?token=`), checked in constant time.

Written from the publicly described flow; the points to verify against the official
documentation once Garmin approves access (#59) are listed in the pull request: the OAuth
addresses and scopes, the shape of the ping and deregistration bodies, the `callbackURL` format,
and how the user id is read.
"""

import hmac
import json
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import parse_qs, urlencode, urlsplit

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
from montaro_api.modules.integrations_garmin.settings import GarminSettings, get_garmin_settings

ACTIVITY_FILE_PATH = "/wellness-api/rest/activityFile"
USER_ID_PATH = "/wellness-api/rest/user/id"
REGISTRATION_PATH = "/wellness-api/rest/user/registration"
COURSE_PATH = "/training-api/courses/v1/course"


def file_id_from_callback(url: Any, api_url: str) -> str | None:
    """The activity-file id of a ping `callbackURL`; `None` unless it points at Garmin's API.

    The id is the only part kept: the download address is rebuilt from the configured API URL,
    so a forged ping cannot make the server fetch an arbitrary address.
    """
    if not isinstance(url, str):
        return None
    parts, api = urlsplit(url), urlsplit(api_url)
    if parts.scheme != api.scheme or parts.netloc != api.netloc:
        return None
    if parts.path != ACTIVITY_FILE_PATH:
        return None
    ids = parse_qs(parts.query).get("id")
    return ids[0] if ids and ids[0] else None


def token_matches(candidate: str | None) -> bool:
    """Constant-time comparison with the webhook secret; false when none is configured."""
    expected = get_garmin_settings().webhook_token
    return bool(expected and candidate and hmac.compare_digest(candidate, expected))


def parse_pings(body: bytes, api_url: str) -> list[WebhookEvent]:
    """One event per activity-file ping; anything else in the body is ignored."""
    try:
        payload = json.loads(body)
    except ValueError:
        return []
    items = payload.get("activityFiles") if isinstance(payload, dict) else None
    if not isinstance(items, list):
        return []
    events: list[WebhookEvent] = []
    for item in items:
        if not isinstance(item, dict) or item.get("userId") is None:
            continue
        if item.get("fileType") not in (None, "FIT"):
            continue
        file_id = file_id_from_callback(item.get("callbackURL"), api_url)
        if file_id is None:
            continue
        events.append(WebhookEvent(external_user_id=str(item["userId"]), external_id=file_id))
    return events


def parse_deregistrations(body: bytes) -> list[str]:
    """Garmin user ids that withdrew the application (the deregistration notification)."""
    try:
        payload = json.loads(body)
    except ValueError:
        return []
    items = payload.get("deregistrations") if isinstance(payload, dict) else None
    if not isinstance(items, list):
        return []
    return [str(i["userId"]) for i in items if isinstance(i, dict) and i.get("userId") is not None]


class GarminProvider:
    name = "garmin"
    display_name = "Garmin"
    supports_pkce = True

    def __init__(self, settings: GarminSettings | None = None) -> None:
        self._settings = settings

    @property
    def settings(self) -> GarminSettings:
        return self._settings or get_garmin_settings()

    def is_configured(self) -> bool:
        s = self.settings
        return bool(s.client_id and s.client_secret)

    # --- OAuth ---------------------------------------------------------------------------

    def authorize_url(self, state: str, code_challenge: str | None, redirect_uri: str) -> str:
        s = self.settings
        params = {
            "client_id": s.client_id or "",
            "response_type": "code",
            "redirect_uri": redirect_uri,
            "state": state,
        }
        if code_challenge:
            params["code_challenge"] = code_challenge
            params["code_challenge_method"] = "S256"
        return f"{s.authorize_url}?{urlencode(params)}"

    async def _token_request(self, data: dict[str, str]) -> dict[str, Any]:
        s = self.settings
        form = {"client_id": s.client_id or "", "client_secret": s.client_secret or "", **data}
        try:
            async with http_client() as client:
                response = await client.post(s.token_url, data=form)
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

    async def _get(self, access_token: str, url: str, **params: Any) -> httpx.Response:
        try:
            async with http_client(timeout=30.0) as client:
                response = await client.get(
                    url, params=params, headers={"Authorization": f"Bearer {access_token}"}
                )
        except httpx.HTTPError as exc:
            raise ProviderUnavailable from exc
        if response.status_code == 401:
            raise ProviderUnauthorized
        if response.status_code >= 400:
            raise ProviderUnavailable
        return response

    async def exchange_code(self, code: str, verifier: str | None, redirect_uri: str) -> Tokens:
        data = {"grant_type": "authorization_code", "code": code, "redirect_uri": redirect_uri}
        if verifier:
            data["code_verifier"] = verifier
        body = await self._token_request(data)
        response = await self._get(
            str(body["access_token"]), f"{self.settings.api_url}{USER_ID_PATH}"
        )
        try:
            user = response.json()
        except ValueError as exc:
            raise ProviderUnavailable from exc
        user_id = user.get("userId") if isinstance(user, dict) else None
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
        """Deletes the user's registration, which stops Garmin from sending pings for them."""
        try:
            async with http_client() as client:
                await client.delete(
                    f"{self.settings.api_url}{REGISTRATION_PATH}",
                    headers={"Authorization": f"Bearer {tokens.access_token}"},
                )
        except httpx.HTTPError as exc:
            raise ProviderUnavailable from exc

    # --- activities ----------------------------------------------------------------------

    async def list_new_activities(self, conn: Connection, since: datetime | None) -> list[str]:
        """Garmin only pushes: there is nothing to list, so a manual sync imports nothing."""
        return []

    async def fetch_activity(self, conn: Connection, external_id: str) -> ActivityPayload:
        response = await self._get(
            conn.tokens.access_token,
            f"{self.settings.api_url}{ACTIVITY_FILE_PATH}",
            id=external_id,
        )
        if len(response.content) > MAX_IMPORT_BYTES:
            raise ProviderUnavailable
        track = parse_fit_file(response.content)
        if not track.points:
            raise ProviderUnavailable
        started = datetime.fromtimestamp(track.points[0][3] / 1000, UTC)
        return ActivityPayload(
            external_id=external_id,
            type=track.type,
            name=str(track.name or "Garmin")[:120],
            started_at=started,
            points=list(track.points),
        )

    # --- courses -------------------------------------------------------------------------

    async def create_course(self, conn: Connection, body: dict[str, Any]) -> str | None:
        """Creates a course for the user; returns its id when Garmin answers with one."""
        try:
            async with http_client(timeout=30.0) as client:
                response = await client.post(
                    f"{self.settings.api_url}{COURSE_PATH}",
                    json=body,
                    headers={"Authorization": f"Bearer {conn.tokens.access_token}"},
                )
        except httpx.HTTPError as exc:
            raise ProviderUnavailable from exc
        if response.status_code == 401:
            raise ProviderUnauthorized
        if response.status_code >= 400:
            raise ProviderUnavailable
        try:
            answer = response.json()
        except ValueError:
            return None
        course_id = answer.get("courseId") if isinstance(answer, dict) else None
        return str(course_id) if course_id is not None else None

    # --- webhook -------------------------------------------------------------------------

    async def verify_webhook(self, request: Request) -> bool:
        return token_matches(request.query_params.get("token"))

    def parse_webhook(self, body: bytes) -> list[WebhookEvent]:
        return parse_pings(body, self.settings.api_url)


PROVIDER = GarminProvider()
