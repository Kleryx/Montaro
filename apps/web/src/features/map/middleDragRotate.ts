import type { Map as MapLibreMap } from 'maplibre-gl';

/** Degrees of rotation per pixel dragged sideways, and of tilt per pixel dragged up or down. */
const BEARING_PER_PX = 0.5;
const PITCH_PER_PX = 0.4;

/**
 * Drag with the mouse wheel pressed (middle button) to rotate the map sideways and tilt it up and
 * down, as in other map apps. Returns a function that removes the handlers.
 */
export function enableMiddleDragRotate(map: MapLibreMap): () => void {
  const canvas = map.getCanvasContainer();
  let last: { x: number; y: number } | null = null;

  const onMove = (event: MouseEvent) => {
    if (!last) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    last = { x: event.clientX, y: event.clientY };
    map.jumpTo({
      bearing: map.getBearing() + dx * BEARING_PER_PX,
      pitch: Math.min(map.getMaxPitch(), Math.max(0, map.getPitch() - dy * PITCH_PER_PX)),
    });
  };
  const onUp = (event: MouseEvent) => {
    if (event.button !== 1 || !last) return;
    last = null;
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  };
  const onDown = (event: MouseEvent) => {
    if (event.button !== 1) return;
    // No auto-scroll cursor from the browser.
    event.preventDefault();
    map.stop();
    last = { x: event.clientX, y: event.clientY };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  canvas.addEventListener('mousedown', onDown);
  return () => {
    canvas.removeEventListener('mousedown', onDown);
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  };
}
