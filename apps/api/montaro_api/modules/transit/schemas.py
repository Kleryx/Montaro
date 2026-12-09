"""Response of `GET /api/v1/trails/{slug}/transit`."""

from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class StationOut(BaseModel):
    id: UUID
    name: str
    lon: float
    lat: float


class ArrivalOut(BaseModel):
    train_number: str
    category: str | None
    operator: str
    time: str = Field(description="HH:MM, Romanian planned timetable")
    from_: str | None = Field(alias="from", description="Origin of the train")

    model_config = ConfigDict(populate_by_name=True)


class DepartureOut(BaseModel):
    train_number: str
    category: str | None
    operator: str
    time: str
    to: str | None = Field(description="Destination of the train")


class StationLinkOut(BaseModel):
    station: StationOut
    end_kind: Literal["start", "end"]
    distance_m: int = Field(description="Straight-line distance to the trail end")
    arrivals: list[ArrivalOut]
    departures: list[DepartureOut]


class DataInfo(BaseModel):
    source: str
    valid_from: date
    valid_until: date


class TrailTransit(BaseModel):
    stations: list[StationLinkOut]
    data: DataInfo | None
