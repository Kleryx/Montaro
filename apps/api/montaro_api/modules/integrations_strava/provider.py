"""The Strava provider (https://developers.strava.com/docs/).

Official API only. Points to check against the live documentation before enabling: the token
response (`athlete.id`, `expires_at`), the `activity:read_all` scope, the stream keys and the
webhook payload (`aspect_type`, `object_type`, `updates`).
"""

import asyncio
import hmac
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import Request

from montaro_api.core.http import http_client
from montaro_api.core.redis import get_redis
from montaro_api.modules.integrations.base import (
    ActivityPayload,
    Connection,
    Point,
    ProviderUnauthorized,
    ProviderUnavailable,
    Tokens,
    WebhookEvent,
)
from montaro_api.modules.integrations_strava.limiter import (
    RateLimited,
    StravaLimiter,
    seconds_to_next_window,
)
from montaro_api.modules.integrations_strava.mapping import montaro_type
from montaro_api.modules.integrations_strava.settings import StravaSettings, get_strava_settings

AUTHORIZE_URL = "https://www.strava.com/oauth/authorize"
TOKEN_URL = "https://www.strava.com/oauth/token"
DEAUTHORIZE_URL = "https://www.strava.com/oauth/deauthorize"
API = "https://www.strava.com/api/v3"
SCOPE = "activity:read_all"
PAGE_SIZE = 100
MAX_PAGES = 30
# On a `429` the call is repeated once, but only when the window resets soon; otherwise the
# import fails and the next sync takes it again.
MAX_WAIT_S = 60

Sleep = Callable[[float], Awaitable[None]]


def _epoch(value: Any) -> datetime | None:
    return datetime.fromtimestamp(int(value), UTC) if isinstance(value, int | float) else None


def parse_start(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(UTC)


def points_from_streams(started_at: datetime, streams: dict[str, Any]) -> list[Point]:
    """`latlng` is `[lat, lon]`, `time` is seconds from the start, `altitude` is metres."""
    latlng = (streams.get("latlng") or {}).get("data") or []
    times = (streams.get("time") or {}).get("data") or []
    altitude = (streams.get("altitude") or {}).get("data") or []
    base_ms = int(started_at.timestamp() * 1000)
    points: list[Point] = []
    for i, pair in enumerate(latlng):
        if i >= len(times) or not pair or len(pair) < 2:
            break
        ele = altitude[i] if i < len(altitude) else None
        points.append((float(pair[1]), float(pair[0]), ele, base_ms + int(times[i]) * 1000, None))
    return points


class StravaProvider:
    name = "strava"
    display_name = "Strava"
    supports_pkce = False

    def __init__(self, sleep: Sleep = asyncio.sleep) -> None:
        self._sleep = sleep

    @staticmethod
    def _settings() -> StravaSettings:
        return get_strava_settings()

    def is_configured(self) -> bool:
        s = self._settings()
        return bool(s.client_id and s.client_secret)

    def authorize_url(self, state: str, code_challenge: str | None, redirect_uri: str) -> str:
        query = {
            "client_id": self._settings().client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "approval_prompt": "auto",
            "scope": SCOPE,
            "state": state,
        }
        return f"{AUTHORIZE_URL}?{urlencode(query)}"

    # --- requests -----------------------------------------------------------------------------

    async def _request(
        self, method: str, url: str, *, auth: Tokens | None = None, **kwargs: Any
    ) -> httpx.Response:
        """One call to Strava, counted by the limiter; `401` -> unauthorized, others -> unavailable."""
        headers = {"Authorization": f"Bearer {auth.access_token}"} if auth else {}
        for attempt in (0, 1):
            await StravaLimiter(get_redis()).acquire()
            try:
                async with http_client() as client:
                    response = await client.request(method, url, headers=headers, **kwargs)
            except httpx.HTTPError as exc:
                raise ProviderUnavailable("strava did not answer") from exc
            if response.status_code == 429:
                wait = seconds_to_next_window()
                if attempt == 0 and wait <= MAX_WAIT_S:
                    await self._sleep(wait)
                    continue
                raise RateLimited(wait)
            if response.status_code in (401, 403):
                raise ProviderUnauthorized()
            if response.status_code >= 400:
                raise ProviderUnavailable(f"strava answered {response.status_code}")
            return response
        raise ProviderUnavailable("strava rate limit")  # pragma: no cover

    async def _token_call(self, form: dict[str, str]) -> Tokens:
        s = self._settings()
        data = {"client_id": s.client_id or "", "client_secret": s.client_secret or "", **form}
        body = (await self._request("POST", TOKEN_URL, data=data)).json()
        athlete = body.get("athlete") or {}
        return Tokens(
            access_token=body["access_token"],
            refresh_token=body.get("refresh_token"),
            expires_at=_epoch(body.get("expires_at")),
            external_user_id=str(athlete["id"]) if athlete.get("id") is not None else None,
            scopes=(SCOPE,),
        )

    async def exchange_code(self, code: str, verifier: str | None, redirect_uri: str) -> Tokens:
        return await self._token_call({"code": code, "grant_type": "authorization_code"})

    async def refresh(self, tokens: Tokens) -> Tokens:
        return await self._token_call(
            {"grant_type": "refresh_token", "refresh_token": tokens.refresh_token or ""}
        )

    async def revoke(self, tokens: Tokens) -> None:
        await self._request("POST", DEAUTHORIZE_URL, data={"access_token": tokens.access_token})

    # --- activities ---------------------------------------------------------------------------

    async def list_new_activities(self, conn: Connection, since: datetime | None) -> list[str]:
        ids: list[str] = []
        for page in range(1, MAX_PAGES + 1):
            params: dict[str, Any] = {"per_page": PAGE_SIZE, "page": page}
            if since is not None:
                params["after"] = int(since.timestamp())
            rows = (
                await self._request(
                    "GET", f"{API}/athlete/activities", auth=conn.tokens, params=params
                )
            ).json()
            # Without a start point there is no track to import (indoor or manual activities).
            ids.extend(str(r["id"]) for r in rows if r.get("start_latlng"))
            if len(rows) < PAGE_SIZE:
                break
        return ids

    async def fetch_activity(self, conn: Connection, external_id: str) -> ActivityPayload:
        detail = (
            await self._request("GET", f"{API}/activities/{external_id}", auth=conn.tokens)
        ).json()
        streams = (
            await self._request(
                "GET",
                f"{API}/activities/{external_id}/streams",
                auth=conn.tokens,
                params={"keys": "latlng,altitude,time", "key_by_type": "true"},
            )
        ).json()
        started_at = parse_start(detail["start_date"])
        return ActivityPayload(
            external_id=external_id,
            type=montaro_type(detail.get("sport_type") or detail.get("type")),
            name=str(detail.get("name") or ""),
            started_at=started_at,
            points=points_from_streams(started_at, streams),
        )

    # --- webhook ------------------------------------------------------------------------------

    async def verify_webhook(self, request: Request) -> bool:
        return token_matches(request.query_params.get("token"))

    def parse_webhook(self, body: bytes) -> list[WebhookEvent]:
        """Only `activity` `create` events: the generic route imports; `update`, `delete` and
        `deauthorize` are handled by this module's own route (`router.py`)."""
        from montaro_api.modules.integrations_strava.events import parse_events

        return [
            WebhookEvent(external_user_id=e.owner_id, external_id=e.object_id)
            for e in parse_events(body)
            if e.object_type == "activity" and e.aspect_type == "create"
        ]


def token_matches(candidate: str | None) -> bool:
    """Constant-time comparison with the webhook secret; false when none is configured."""
    expected = get_strava_settings().webhook_verify_token
    return bool(expected and candidate and hmac.compare_digest(candidate, expected))


PROVIDER = StravaProvider()
