import type { Map as MapLibreMap } from 'maplibre-gl';

/** Degrees of rotation or tilt per pixel of drag. */
const DEGREES_PER_PIXEL = 0.4;

/**
 * Turning and tilting the map like in Google Earth, with the directions Earth uses:
 * - a drag with the right button (a two-finger click on a trackpad), or
 * - Shift + drag with one finger or the mouse.
 * Sideways turns the map, up and down tilts it. This replaces MapLibre's own right-button drag
 * (which turns the other way) and its Shift + drag box zoom.
 * Returns the function that removes the listeners.
 */
export function enableTrackpadPan(map: MapLibreMap): () => void {
  const container = map.getCanvasContainer();
  map.boxZoom.disable();

  let last: { x: number; y: number } | null = null;
  const onMove = (event: MouseEvent) => {
    if (!last) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    last = { x: event.clientX, y: event.clientY };
    map.jumpTo({
      bearing: map.getBearing() + dx * DEGREES_PER_PIXEL,
      pitch: Math.min(map.getMaxPitch(), Math.max(0, map.getPitch() + dy * DEGREES_PER_PIXEL)),
    });
  };
  const onUp = () => {
    last = null;
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  };
  const onDown = (event: MouseEvent) => {
    const rightButton = event.button === 2 || (event.button === 0 && event.ctrlKey);
    if (!rightButton && !(event.button === 0 && event.shiftKey)) return;
    event.preventDefault();
    event.stopPropagation(); // MapLibre does not see it: no pan, no rotation of its own.
    last = { x: event.clientX, y: event.clientY };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };
  const onContextMenu = (event: MouseEvent) => event.preventDefault();

  container.addEventListener('mousedown', onDown, { capture: true });
  container.addEventListener('contextmenu', onContextMenu);
  return () => {
    container.removeEventListener('mousedown', onDown, { capture: true });
    container.removeEventListener('contextmenu', onContextMenu);
    onUp();
  };
}
