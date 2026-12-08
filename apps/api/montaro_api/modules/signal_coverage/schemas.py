"""Request models of signal coverage."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field


class SampleIn(BaseModel):
    lon: Annotated[float, Field(ge=-180, le=180)]
    lat: Annotated[float, Field(ge=-90, le=90)]
    recorded_at: datetime
    network_type: Literal["none", "2g", "3g", "4g", "5g"]
    signal_level: Annotated[int, Field(ge=0, le=4)] | None = None
    carrier_mcc_mnc: Annotated[str, Field(pattern=r"^\d{3}-\d{2,3}$")] | None = None


class SamplesIn(BaseModel):
    samples: Annotated[list[SampleIn], Field(min_length=1, max_length=500)]


class ConsentIn(BaseModel):
    enabled: bool


class ConsentOut(BaseModel):
    enabled: bool
