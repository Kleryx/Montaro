"""Copernicus DEM GLO-30 reader: bilinear sampling of a GeoTIFF or VRT.

Coordinates are `(lon, lat)`, as in GeoJSON. A point outside the raster, or whose four neighbouring
pixels include nodata, has no elevation: `sample` returns `None` and `sample_many` returns NaN.
Elevations are never replaced with 0.
"""

from collections.abc import Sequence
from pathlib import Path
from types import TracebackType
from typing import Self

import numpy as np
import rasterio  # type: ignore[import-untyped]
from numpy.typing import NDArray
from rasterio.windows import Window  # type: ignore[import-untyped]

ATTRIBUTION = (
    "Copernicus DEM GLO-30: © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 "
    "provided under COPERNICUS by the European Union and ESA; all rights reserved"
)

BLOCK_PIXELS = 1024  # `sample_many` reads one window of this size per group of nearby points


class DemSampler:
    """Reads elevations from a DEM raster (GeoTIFF or VRT)."""

    def __init__(self, path: str | Path) -> None:
        self._dataset = rasterio.open(path)
        transform = self._dataset.transform
        if transform.b != 0 or transform.d != 0:
            raise ValueError("DEM rasters with rotation are not supported")
        self._left = transform.c
        self._top = transform.f
        self._res_x = transform.a
        self._res_y = -transform.e  # positive: rows go south
        self._width = self._dataset.width
        self._height = self._dataset.height
        self._nodata = self._dataset.nodata

    def close(self) -> None:
        self._dataset.close()

    def __enter__(self) -> Self:
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None:
        self.close()

    def _pixel_position(
        self, lon: NDArray[np.float64], lat: NDArray[np.float64]
    ) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.bool_]]:
        """Fractional pixel-centre coordinates and whether each point lies inside the raster."""
        col = (lon - self._left) / self._res_x
        row = (self._top - lat) / self._res_y
        inside = (col >= 0) & (col <= self._width) & (row >= 0) & (row <= self._height)
        # Pixel centres sit at +0.5; keep the interpolation inside the raster at the edges.
        fx = np.clip(col - 0.5, 0, self._width - 1)
        fy = np.clip(row - 0.5, 0, self._height - 1)
        return fx, fy, inside

    def _read(self, window: Window) -> NDArray[np.float64]:
        data: NDArray[np.float64] = self._dataset.read(1, window=window).astype(np.float64)
        if self._nodata is not None:
            data[data == self._nodata] = np.nan
        return data

    def _interpolate(
        self,
        block: NDArray[np.float64],
        x0: int,
        y0: int,
        fx: NDArray[np.float64],
        fy: NDArray[np.float64],
    ) -> NDArray[np.float64]:
        """Bilinear values for points whose 2×2 neighbourhood lies in `block` (origin x0, y0)."""
        ix = (
            np.minimum(np.floor(fx).astype(int), self._width - 2)
            if self._width > 1
            else (np.zeros(fx.shape, dtype=int))
        )
        iy = (
            np.minimum(np.floor(fy).astype(int), self._height - 2)
            if self._height > 1
            else (np.zeros(fy.shape, dtype=int))
        )
        tx = fx - ix
        ty = fy - iy
        cx = ix - x0
        cy = iy - y0
        nx = np.minimum(cx + 1, block.shape[1] - 1)
        ny = np.minimum(cy + 1, block.shape[0] - 1)
        top = block[cy, cx] * (1 - tx) + block[cy, nx] * tx
        bottom = block[ny, cx] * (1 - tx) + block[ny, nx] * tx
        result: NDArray[np.float64] = top * (1 - ty) + bottom * ty
        return result

    def sample(self, lon: float, lat: float) -> float | None:
        """Elevation in metres at a point, or `None` outside the raster or on nodata."""
        value = float(self.sample_many([(lon, lat)])[0])
        return None if np.isnan(value) else value

    def sample_many(
        self, coords: Sequence[tuple[float, float]] | NDArray[np.float64]
    ) -> NDArray[np.float64]:
        """Elevations for many `(lon, lat)` points; NaN where there is no value."""
        points = np.asarray(coords, dtype=np.float64).reshape(-1, 2)
        out = np.full(len(points), np.nan)
        if len(points) == 0:
            return out
        fx, fy, inside = self._pixel_position(points[:, 0], points[:, 1])
        index = np.flatnonzero(inside)
        if index.size == 0:
            return out
        bx = (fx[index] // BLOCK_PIXELS).astype(int)
        by = (fy[index] // BLOCK_PIXELS).astype(int)
        keys = by * (self._width // BLOCK_PIXELS + 2) + bx
        order = np.argsort(keys, kind="stable")
        sorted_index = index[order]
        sorted_keys = keys[order]
        boundaries = np.flatnonzero(np.diff(sorted_keys)) + 1
        for group in np.split(sorted_index, boundaries):
            gx, gy = fx[group], fy[group]
            x0 = max(0, min(int(np.floor(gx.min())), self._width - 2))
            y0 = max(0, min(int(np.floor(gy.min())), self._height - 2))
            x1 = min(int(np.floor(gx.max())) + 2, self._width)
            y1 = min(int(np.floor(gy.max())) + 2, self._height)
            block = self._read(Window(x0, y0, x1 - x0, y1 - y0))
            out[group] = self._interpolate(block, x0, y0, gx, gy)
        return out
