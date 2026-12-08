"""Response models of the viewshed module."""

from typing import Literal

from pydantic import BaseModel


class VisiblePeak(BaseModel):
    poi_id: str
    name: str
    ele_m: int
    distance_m: int
    bearing_deg: int
    elevation_angle_deg: float


class Observer(BaseModel):
    lon: float
    lat: float
    # Eye height above sea level: the terrain model at the point plus 1.7 m.
    ele_m: float


class VisiblePeaks(BaseModel):
    items: list[VisiblePeak]
    observer: Observer
    # The result comes from the terrain model only; weather, vegetation and buildings are ignored.
    notice: Literal["model_based"] = "model_based"
