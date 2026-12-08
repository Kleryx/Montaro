"""The provider protocol and the data types a provider exchanges with the framework.

A provider (`modules/integrations_<name>/provider.py`, variable `PROVIDER`) talks to the external
service only through `core.http.http_client`. It never returns health data (heart rate, sleep):
an `ActivityPayload` holds the track and its basic description, nothing else.
"""

import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Protocol, runtime_checkable

from fastapi import Request

PROVIDER_NAMES: dict[str, str] = {
    "strava": "Strava",
    "garmin": "Garmin",
    "suunto": "Suunto",
    "coros": "COROS",
    "polar": "Polar",
    "wahoo": "Wahoo",
}

# `uuid5(INTEGRATIONS_NAMESPACE, "<provider>:<external id>")` is the `client_id` of an imported
# activity, so the same external activity can never be stored twice.
INTEGRATIONS_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_DNS, "integrations.montaro")

# [lon, lat, ele_or_null, t_unix_ms, accuracy_m_or_null], the shape of `ActivityCreate.points`.
Point = tuple[float, float, float | None, int, float | None]


class ProviderUnauthorized(Exception):
    """The provider answered `401`: the stored tokens no longer work."""


class ProviderUnavailable(Exception):
    """The provider did not answer or answered with an error that is not `401`."""


@dataclass(frozen=True)
class Tokens:
    access_token: str
    refresh_token: str | None
    expires_at: datetime | None
    external_user_id: str | None = None
    scopes: tuple[str, ...] = ()


@dataclass(frozen=True)
class Connection:
    """A user's connection with decrypted tokens, handed to the provider calls."""

    id: uuid.UUID
    user_id: uuid.UUID
    provider: str
    external_user_id: str
    tokens: Tokens


@dataclass(frozen=True)
class ActivityPayload:
    external_id: str
    type: str
    name: str
    started_at: datetime
    points: list[Point] = field(default_factory=list)


@dataclass(frozen=True)
class WebhookEvent:
    external_user_id: str
    external_id: str


@runtime_checkable
class Provider(Protocol):
    name: str
    display_name: str
    supports_pkce: bool

    def is_configured(self) -> bool:
        """Whether the provider's client id/secret are set; otherwise it answers `503`."""
        ...

    def authorize_url(self, state: str, code_challenge: str | None, redirect_uri: str) -> str: ...

    async def exchange_code(
        self, code: str, verifier: str | None, redirect_uri: str
    ) -> Tokens: ...

    async def refresh(self, tokens: Tokens) -> Tokens: ...

    async def revoke(self, tokens: Tokens) -> None: ...

    async def list_new_activities(
        self, conn: Connection, since: datetime | None
    ) -> list[str]:
        """External ids of the activities newer than `since` (all recent ones when `None`)."""
        ...

    async def fetch_activity(self, conn: Connection, external_id: str) -> ActivityPayload: ...

    async def verify_webhook(self, request: Request) -> bool: ...

    def parse_webhook(self, body: bytes) -> list[WebhookEvent]: ...
