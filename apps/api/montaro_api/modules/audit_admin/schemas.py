import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel

from montaro_api.core.pagination import Page


class Actor(BaseModel):
    id: uuid.UUID
    display_name: str


class AuditEntry(BaseModel):
    id: uuid.UUID
    actor: Actor | None
    action: str
    target_type: str | None
    target_id: str | None
    before: dict[str, Any] | None
    after: dict[str, Any] | None
    ip_prefix: str | None
    created_at: datetime


AuditPage = Page[AuditEntry]
