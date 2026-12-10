import type { Map as MapLibreMap } from 'maplibre-gl';

/** Degrees of rotation or tilt per pixel of a Shift + drag. */
const DEGREES_PER_PIXEL = 0.4;

/**
 * Like Google Earth:
 * - two fingers on a trackpad move the map, and a pinch (a wheel event with `ctrlKey`) zooms;
 *   a mouse wheel still zooms. MapLibre alone zooms on every two-finger swipe;
 * - Shift + drag with one finger (or the mouse) turns the map sideways and tilts it up and down.
 *   That replaces MapLibre's Shift + drag box zoom.
 * Returns the function that removes the listeners.
 */
export function enableTrackpadPan(map: MapLibreMap): () => void {
  const container = map.getCanvasContainer();
  map.boxZoom.disable();

  const onWheel = (event: WheelEvent) => {
    if (event.ctrlKey || event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) return; // Pinch or mouse.
    // A mouse wheel moves only up and down, in coarse whole steps; a trackpad sends small,
    // often fractional deltas and sideways movement too.
    const trackpad =
      event.deltaX !== 0 || !Number.isInteger(event.deltaY) || Math.abs(event.deltaY) < 40;
    if (!trackpad) return;
    event.preventDefault();
    event.stopPropagation();
    // The map follows the fingers, as in Google Earth.
    map.panBy([-event.deltaX, -event.deltaY], { animate: false });
  };

  let last: { x: number; y: number } | null = null;
  const onMove = (event: MouseEvent) => {
    if (!last) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    last = { x: event.clientX, y: event.clientY };
    map.jumpTo({
      bearing: map.getBearing() - dx * DEGREES_PER_PIXEL,
      pitch: Math.min(map.getMaxPitch(), Math.max(0, map.getPitch() - dy * DEGREES_PER_PIXEL)),
    });
  };
  const onUp = () => {
    last = null;
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  };
  const onDown = (event: MouseEvent) => {
    if (!event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation(); // Not a pan for MapLibre.
    last = { x: event.clientX, y: event.clientY };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  container.addEventListener('wheel', onWheel, { capture: true, passive: false });
  container.addEventListener('mousedown', onDown, { capture: true });
  return () => {
    container.removeEventListener('wheel', onWheel, { capture: true });
    container.removeEventListener('mousedown', onDown, { capture: true });
    onUp();
  };
}
