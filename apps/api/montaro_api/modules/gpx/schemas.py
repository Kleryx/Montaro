"""Request and response models of the gpx module."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator

Lon = Annotated[float, Field(ge=-180, le=180)]
Lat = Annotated[float, Field(ge=-90, le=90)]
MAX_EXPORT_POINTS = 200_000


def _check_position(position: list[float]) -> list[float]:
    if len(position) not in (2, 3):
        raise ValueError("a position is [lon, lat] or [lon, lat, ele]")
    lon, lat = position[0], position[1]
    if not (-180 <= lon <= 180 and -90 <= lat <= 90):
        raise ValueError("lon must be in [-180, 180] and lat in [-90, 90]")
    return position


def _check_line(line: list[list[float]]) -> list[list[float]]:
    if len(line) < 2:
        raise ValueError("a line needs at least 2 positions")
    return [_check_position(p) for p in line]


class LineStringGeometry(BaseModel):
    type: Literal["LineString"]
    coordinates: list[list[float]]

    @field_validator("coordinates")
    @classmethod
    def valid(cls, value: list[list[float]]) -> list[list[float]]:
        if len(value) > MAX_EXPORT_POINTS:
            raise ValueError("too many positions")
        return _check_line(value)


class MultiLineStringGeometry(BaseModel):
    type: Literal["MultiLineString"]
    coordinates: list[list[list[float]]]

    @field_validator("coordinates")
    @classmethod
    def valid(cls, value: list[list[list[float]]]) -> list[list[list[float]]]:
        if not value:
            raise ValueError("at least one line is needed")
        if sum(len(line) for line in value) > MAX_EXPORT_POINTS:
            raise ValueError("too many positions")
        return [_check_line(line) for line in value]


class ExportWaypoint(BaseModel):
    name: Annotated[str, Field(max_length=200)] | None = None
    lon: Lon
    lat: Lat


class ExportRequest(BaseModel):
    name: Annotated[str, Field(min_length=1, max_length=120)]
    geometry: Annotated[LineStringGeometry | MultiLineStringGeometry, Field(discriminator="type")]
    waypoints: Annotated[list[ExportWaypoint], Field(max_length=1000)] = []


class Track(BaseModel):
    name: str | None
    geometry: dict[str, object]
    points: int
    length_m: int


class Waypoint(BaseModel):
    name: str | None
    lon: float
    lat: float
    ele_m: float | None


class GpxWarning(BaseModel):
    code: str
    details: dict[str, object]


class ParseResult(BaseModel):
    tracks: list[Track]
    routes: list[Track]
    waypoints: list[Waypoint]
    warnings: list[GpxWarning]
