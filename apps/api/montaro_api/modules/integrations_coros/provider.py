"""COROS Open API provider: OAuth 2.0, workout notifications and FIT download (issue #218).

Only the track is imported: the FIT file is parsed by `modules/activities/importers.py`, which
ignores heart rate and other health data. Official partner API only.

Points to check against the COROS partner documentation before enabling (it is not public):
- the authorize and token addresses and the shape of the token response (`openId`, `expires_in`);
- the refresh and deauthorize calls;
- the sport list/detail calls (`/v2/coros/sport/list`, `/v2/coros/sport/detail`) and their date format;
- the notification body (`sportDataList`, `labelId`, `mode`, `fitUrl`) and its authentication
  (the `client` and `secret` headers are compared with the client id and secret);
- the table of sport modes in `mapping.py`.
"""

import hmac
import json
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlencode, urlsplit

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
from montaro_api.modules.integrations_coros.mapping import resolve_type
from montaro_api.modules.integrations_coros.settings import CorosSettings, get_coros_settings

OK_RESULT = "0000"
MAX_LOOKBACK_DAYS = 30


def _unwrap(body: Any) -> dict[str, Any]:
    """COROS answers `{"result": "0000", "message": "OK", "data": ...}`; `data` is the payload."""
    if not isinstance(body, dict):
        raise ProviderUnavailable
    result = body.get("result")
    if result is not None and result != OK_RESULT:
        if result in ("1019", "1020"):  # invalid or expired token
            raise ProviderUnauthorized
        raise ProviderUnavailable
    data = body.get("data")
    return data if isinstance(data, dict) else body


def _ms_to_datetime(value: Any) -> datetime | None:
    if isinstance(value, int | float) and not isinstance(value, bool):
        return datetime.fromtimestamp(value / 1000 if value > 10**11 else value, UTC)
    return None


class CorosProvider:
    name = "coros"
    display_name = "COROS"
    supports_pkce = False

    def __init__(self, settings: CorosSettings | None = None) -> None:
        self._settings = settings

    @property
    def settings(self) -> CorosSettings:
        return self._settings or get_coros_settings()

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
                "state": state,
            }
        )
        return f"{s.api_url}/oauth2/authorize?{query}"

    async def _post(self, path: str, payload: dict[str, str]) -> dict[str, Any]:
        s = self.settings
        body = {"client_id": s.client_id or "", "client_secret": s.client_secret or "", **payload}
        try:
            async with http_client() as client:
                response = await client.post(f"{s.api_url}{path}", json=body)
        except httpx.HTTPError as exc:
            raise ProviderUnavailable from exc
        if response.status_code in (400, 401, 403):
            raise ProviderUnauthorized
        if response.status_code >= 400:
            raise ProviderUnavailable
        try:
            return _unwrap(response.json())
        except ValueError as exc:
            raise ProviderUnavailable from exc

    @staticmethod
    def _tokens(data: dict[str, Any], external_user_id: str | None) -> Tokens:
        if not data.get("access_token"):
            raise ProviderUnavailable
        expires_in = data.get("expires_in")
        expires_at = (
            datetime.now(UTC) + timedelta(seconds=int(expires_in))
            if isinstance(expires_in, int | float)
            else None
        )
        return Tokens(
            access_token=str(data["access_token"]),
            refresh_token=data.get("refresh_token"),
            expires_at=expires_at,
            external_user_id=external_user_id,
        )

    async def exchange_code(self, code: str, verifier: str | None, redirect_uri: str) -> Tokens:
        data = await self._post(
            "/oauth2/accesstoken",
            {"code": code, "grant_type": "authorization_code", "redirect_uri": redirect_uri},
        )
        open_id = data.get("openId")
        if open_id is None:
            raise ProviderUnavailable
        return self._tokens(data, str(open_id))

    async def refresh(self, tokens: Tokens) -> Tokens:
        if not tokens.refresh_token:
            raise ProviderUnauthorized
        data = await self._post(
            "/oauth2/refresh-token",
            {"grant_type": "refresh_token", "refresh_token": tokens.refresh_token},
        )
        return self._tokens(data, tokens.external_user_id)

    async def revoke(self, tokens: Tokens) -> None:
        await self._post("/oauth2/deauthorize", {"token": tokens.access_token})

    # --- activities ----------------------------------------------------------------------

    async def _get(self, conn: Connection, path: str, **params: Any) -> dict[str, Any]:
        query = {"token": conn.tokens.access_token, "openId": conn.external_user_id, **params}
        try:
            async with http_client() as client:
                response = await client.get(f"{self.settings.api_url}{path}", params=query)
        except httpx.HTTPError as exc:
            raise ProviderUnavailable from exc
        if response.status_code == 401:
            raise ProviderUnauthorized
        if response.status_code >= 400:
            raise ProviderUnavailable
        try:
            return _unwrap(response.json())
        except ValueError as exc:
            raise ProviderUnavailable from exc

    async def list_new_activities(self, conn: Connection, since: datetime | None) -> list[str]:
        now = datetime.now(UTC)
        start = max(since or now - timedelta(days=MAX_LOOKBACK_DAYS), now - timedelta(days=MAX_LOOKBACK_DAYS))
        body = await self._get(
            conn,
            "/v2/coros/sport/list",
            startDate=start.strftime("%Y%m%d"),
            endDate=now.strftime("%Y%m%d"),
        )
        items = body.get("dataList") or body.get("sportDataList") or []
        found: list[tuple[datetime, str]] = []
        for item in items if isinstance(items, list) else []:
            if not isinstance(item, dict) or item.get("labelId") is None:
                continue
            started = _ms_to_datetime(item.get("startTime"))
            if started is not None and since is not None and started <= since:
                continue
            found.append((started or datetime.min.replace(tzinfo=UTC), str(item["labelId"])))
        found.sort(key=lambda pair: pair[0], reverse=True)
        return [external_id for _, external_id in found]

    async def fetch_activity(self, conn: Connection, external_id: str) -> ActivityPayload:
        detail = await self._get(conn, "/v2/coros/sport/detail", labelId=external_id)
        file_url = detail.get("fitUrl")
        if not isinstance(file_url, str) or urlsplit(file_url).scheme != "https":
            raise ProviderUnavailable  # no FIT file (e.g. an indoor workout): nothing to import
        track = parse_fit_file(await self._download(file_url))
        started = _ms_to_datetime(detail.get("startTime"))
        if started is None and track.points:
            started = datetime.fromtimestamp(track.points[0][3] / 1000, UTC)
        if started is None:
            raise ProviderUnavailable
        return ActivityPayload(
            external_id=external_id,
            type=resolve_type(detail.get("mode"), track.type),
            name=str(track.name or "COROS")[:120],
            started_at=started,
            points=list(track.points),
        )

    async def _download(self, url: str) -> bytes:
        """The FIT file is on a signed address: no credentials are sent there."""
        try:
            async with http_client(timeout=30.0) as client:
                response = await client.get(url)
        except httpx.HTTPError as exc:
            raise ProviderUnavailable from exc
        if response.status_code >= 400 or len(response.content) > MAX_IMPORT_BYTES:
            raise ProviderUnavailable
        return response.content

    # --- notifications -------------------------------------------------------------------

    async def verify_webhook(self, request: Request) -> bool:
        """COROS sends the partner's client id and secret in the `client` and `secret` headers."""
        s = self.settings
        if not (s.client_id and s.client_secret):
            return False
        client = request.headers.get("client", "")
        secret = request.headers.get("secret", "")
        return hmac.compare_digest(client.encode(), s.client_id.encode()) and hmac.compare_digest(
            secret.encode(), s.client_secret.encode()
        )

    def parse_webhook(self, body: bytes) -> list[WebhookEvent]:
        try:
            payload = json.loads(body)
        except ValueError:
            return []
        items = payload.get("sportDataList") if isinstance(payload, dict) else None
        events: list[WebhookEvent] = []
        for item in items if isinstance(items, list) else []:
            if not isinstance(item, dict):
                continue
            open_id, label_id = item.get("openId"), item.get("labelId")
            if open_id is None or label_id is None:
                continue
            events.append(WebhookEvent(external_user_id=str(open_id), external_id=str(label_id)))
        return events


PROVIDER = CorosProvider()
