"""Response models of the integrations module."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

ConnectionStatus = Literal["active", "error", "revoked"]


class IntegrationItem(BaseModel):
    provider: str
    name: str
    enabled: bool
    connected: bool
    status: ConnectionStatus | None
    last_sync_at: datetime | None
    last_error: str | None


class IntegrationList(BaseModel):
    items: list[IntegrationItem]


class Queued(BaseModel):
    status: Literal["queued"] = "queued"


class WebhookAck(BaseModel):
    queued: int
