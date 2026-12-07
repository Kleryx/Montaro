import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel

from montaro_api.core.pagination import Page

Kind = Literal["osm", "dem", "tiles", "transit", "routing"]
Status = Literal["running", "succeeded", "failed", "aborted"]
Severity = Literal["info", "warning", "error"]


class IssueCounts(BaseModel):
    info: int = 0
    warning: int = 0
    error: int = 0


class RunOut(BaseModel):
    id: uuid.UUID
    kind: Kind
    status: Status
    started_at: datetime
    finished_at: datetime | None
    source_date: datetime | None
    error: str | None
    # The headline numbers of `stats` (only the keys the run recorded).
    main_stats: dict[str, Any]
    issue_counts: IssueCounts


class RunDetail(RunOut):
    source_url: str | None
    source_checksum: str | None
    stats: dict[str, Any]
    issue_codes: list[str]


class TrailRef(BaseModel):
    id: uuid.UUID
    slug: str
    name: str | None


class IssueOut(BaseModel):
    id: str
    severity: Severity
    code: str
    osm_type: str | None
    osm_id: int | None
    trail_id: uuid.UUID | None
    trail: TrailRef | None
    details: dict[str, Any] | None
    created_at: datetime


class ReportOut(BaseModel):
    run_id: uuid.UUID
    markdown: str


RunPage = Page[RunOut]
IssuePage = Page[IssueOut]
