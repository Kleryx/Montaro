const EARTH_CIRCUMFERENCE_M = 40_075_016.686;
const TILE_SIZE = 512;

/** Metres per CSS pixel at `latitude` and `zoom` (MapLibre uses 512 px tiles). */
export function metersPerPixel(latitude: number, zoom: number): number {
  return (EARTH_CIRCUMFERENCE_M * Math.cos((latitude * Math.PI) / 180)) / (TILE_SIZE * 2 ** zoom);
}

/** The longest round distance (1, 2 or 5 × 10ⁿ metres) that fits in `maxWidth` pixels. */
export function scaleBar(latitude: number, zoom: number, maxWidth = 100) {
  const mpp = metersPerPixel(latitude, zoom);
  const maxMeters = mpp * maxWidth;
  const magnitude = 10 ** Math.floor(Math.log10(maxMeters));
  const step = [5, 2, 1].find((factor) => factor * magnitude <= maxMeters) ?? 1;
  const meters = step * magnitude;
  return { meters, width: Math.round(meters / mpp) };
}
