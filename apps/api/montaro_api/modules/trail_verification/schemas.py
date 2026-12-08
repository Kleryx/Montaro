"""Request and response models of the trail_verification module."""

import uuid
from datetime import date
from typing import Literal, Self

from pydantic import BaseModel, Field, HttpUrl, TypeAdapter, field_validator, model_validator

from montaro_api.core import models as m

Method = Literal["field", "official_source"]

NOTE_MAX = 500
URL_MAX = 2000
_HTTPS = TypeAdapter(HttpUrl)


class VerificationIn(BaseModel):
    method: Method
    source_url: str | None = Field(default=None, max_length=URL_MAX)
    note: str | None = Field(default=None, max_length=NOTE_MAX)
    verified_at: date

    @field_validator("source_url", "note")
    @classmethod
    def _blank_is_none(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @field_validator("source_url")
    @classmethod
    def _https_only(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not value.startswith("https://"):
            raise ValueError("source_url must be an https URL")
        _HTTPS.validate_python(value)
        return value

    @field_validator("verified_at")
    @classmethod
    def _not_in_future(cls, value: date) -> date:
        if value > m.now().date():
            raise ValueError("verified_at cannot be in the future")
        return value

    @model_validator(mode="after")
    def _official_source_needs_url(self) -> Self:
        if self.method == "official_source" and self.source_url is None:
            raise ValueError("source_url is required for official_source")
        return self


class PublicVerification(BaseModel):
    verified_at: date
    method: Method
    source_url: str | None
    # The trail geometry changed after the verification.
    stale: bool


class AdminVerification(PublicVerification):
    note: str | None
    verified_by: uuid.UUID | None


class VerifiedTrail(AdminVerification):
    trail_id: uuid.UUID
    slug: str | None
    name: str | None
