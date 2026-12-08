"""Request and response models of the translation endpoint."""

import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict

TargetType = Literal["review", "report", "question", "answer"]
Language = Literal["ro", "en"]


class TranslateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_type: TargetType
    target_id: uuid.UUID
    to: Language


class TranslateResponse(BaseModel):
    text: str
    provider: str
    cached: bool
