"""Copernicus DEM GLO-30 tiles (1°×1° Cloud Optimized GeoTIFF) on the public AWS bucket."""

import math
from dataclasses import dataclass

BASE_URL = "https://copernicus-dem-30m.s3.amazonaws.com"


@dataclass(frozen=True, order=True)
class Tile:
    """The tile whose south-west corner is `(lat, lon)`, both whole degrees."""

    lat: int
    lon: int

    @property
    def stem(self) -> str:
        ns = "N" if self.lat >= 0 else "S"
        ew = "E" if self.lon >= 0 else "W"
        return f"Copernicus_DSM_COG_10_{ns}{abs(self.lat):02d}_00_{ew}{abs(self.lon):03d}_00_DEM"

    @property
    def filename(self) -> str:
        return f"{self.stem}.tif"

    @property
    def url(self) -> str:
        return f"{BASE_URL}/{self.stem}/{self.filename}"


class InvalidBboxError(ValueError):
    pass


def parse_bbox(text: str) -> tuple[float, float, float, float]:
    """`min_lon,min_lat,max_lon,max_lat`."""
    try:
        values = tuple(float(part) for part in text.split(","))
    except ValueError as exc:
        raise InvalidBboxError(f"bbox invalid: {text!r}") from exc
    if len(values) != 4:
        raise InvalidBboxError("bbox trebuie să aibă 4 valori: min_lon,min_lat,max_lon,max_lat")
    min_lon, min_lat, max_lon, max_lat = values
    if not (min_lon < max_lon and min_lat < max_lat):
        raise InvalidBboxError("bbox: minimul trebuie să fie mai mic decât maximul")
    if not (-180 <= min_lon and max_lon <= 180 and -90 <= min_lat and max_lat <= 90):
        raise InvalidBboxError("bbox în afara intervalului valid")
    return min_lon, min_lat, max_lon, max_lat


def tiles_for_bbox(min_lon: float, min_lat: float, max_lon: float, max_lat: float) -> list[Tile]:
    """Every tile that intersects the box. A box edge on a whole degree adds no extra tile."""
    lons = range(math.floor(min_lon), math.ceil(max_lon))
    lats = range(math.floor(min_lat), math.ceil(max_lat))
    return [Tile(lat, lon) for lat in lats for lon in lons]
