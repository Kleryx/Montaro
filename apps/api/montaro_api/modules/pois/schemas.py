"""Response models of the pois module."""

from typing import Any

from pydantic import BaseModel

from montaro_api.modules.trails.schemas import AreaRef, TrailSummary


class PoiFacts(BaseModel):
    """Facts read from the OSM tags. `None` means unknown, never 0 or an estimate."""

    opening_hours: str | None
    website: str | None
    phone: str | None
    capacity: int | None
    drinking_water: bool | None
    # Climbing areas (`climbing_crag`), from the OSM tags: UIAA grades and number of routes.
    # `None` means unknown, never 0.
    climbing_grade_min: str | None = None
    climbing_grade_max: str | None = None
    climbing_routes: int | None = None


class PoiTrail(BaseModel):
    trail: TrailSummary
    distance_from_trail_m: int


class PoiSource(BaseModel):
    osm_type: str
    osm_id: int
    osm_url: str


class PoiDetail(BaseModel):
    id: str
    category: str
    name: str | None
    ele_m: int | None
    geometry: dict[str, Any]
    facts: PoiFacts
    areas: list[AreaRef]
    trails: list[PoiTrail]
    source: PoiSource
    attribution: list[str]


class PoiTrailsPage(BaseModel):
    radius_m: int
    items: list[PoiTrail]


class NearbyPoi(BaseModel):
    id: str
    category: str
    name: str | None
    ele_m: int | None
    geometry: dict[str, Any]
    distance_m: int
    bearing_deg: int


class NearbyPage(BaseModel):
    items: list[NearbyPoi]


class PeakListItem(BaseModel):
    """A named peak of the index. `ele_m` is `None` when OSM has no altitude: never a guess."""

    id: str
    name: str
    ele_m: int | None
    geometry: dict[str, Any]
    massif: str | None
    # Only when the request has the user's position (`lon` and `lat`).
    distance_m: int | None = None


class PeakListPage(BaseModel):
    items: list[PeakListItem]
    total: int
    offset: int
    limit: int
    attribution: list[str]
