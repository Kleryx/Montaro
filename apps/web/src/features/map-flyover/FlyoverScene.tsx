'use client';

import { useEffect, useMemo, useRef } from 'react';

import { useMap, useMapLayer } from '@/features/map';
import { TERRAIN_EXAGGERATION, TERRAIN_SOURCE } from '@/features/map-terrain/TerrainToggle';

import { cameraAt, type FlyoverPath } from './flyover';

const LINE_SOURCE = 'map-flyover-line';

export type FlyoverStatus =
  'loading' | 'playing' | 'paused' | 'stopped' | 'finished' | 'unavailable';

export interface FlyoverSceneProps {
  parts: readonly (readonly (readonly number[])[])[];
  path: FlyoverPath;
  durationMs: number;
  /** Playback speed multiplier (1, 2 or 4). */
  speed?: number;
  status: FlyoverStatus;
  /** The map is ready: `true` with the terrain, `false` when the style has no `terrain` source. */
  onReady: (hasTerrain: boolean) => void;
  /** Metres along the trail, on every animation frame. */
  onProgress: (distance: number) => void;
  onFinish: () => void;
}

/**
 * Inside `MapView`: draws the trail, turns the terrain on and moves the camera along the path
 * while `status` is `playing`. The elapsed time survives a pause.
 */
export function FlyoverScene({
  parts,
  path,
  durationMs,
  speed = 1,
  status,
  onReady,
  onProgress,
  onFinish,
}: FlyoverSceneProps) {
  const { map, styleVersion } = useMap();
  const elapsed = useRef(0);
  const callbacks = useRef({ onReady, onProgress, onFinish });
  callbacks.current = { onReady, onProgress, onFinish };
  const speedRef = useRef(speed);
  speedRef.current = speed;

  const data = useMemo(
    () => ({
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'MultiLineString' as const, coordinates: parts as number[][][] },
    }),
    [parts],
  );
  useMapLayer({
    id: LINE_SOURCE,
    group: 'map-flyover',
    source: { type: 'geojson', data },
    layers: [
      {
        id: `${LINE_SOURCE}-casing`,
        type: 'line',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 8 },
      },
      {
        id: `${LINE_SOURCE}-line`,
        type: 'line',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#C2410C', 'line-width': 4 },
      },
    ],
  });

  // Each style load (first, theme or language) drops the terrain: apply it again.
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const hasTerrain = Boolean(map.getSource(TERRAIN_SOURCE));
    if (hasTerrain) {
      map.setTerrain({ source: TERRAIN_SOURCE, exaggeration: TERRAIN_EXAGGERATION });
      const start = cameraAt(path, (elapsed.current / durationMs) * path.length);
      if (start) map.jumpTo(start);
    }
    callbacks.current.onReady(hasTerrain);
  }, [map, styleVersion, path, durationMs]);

  useEffect(() => {
    if (!map || styleVersion === 0 || status !== 'playing') return;
    let frame = 0;
    let last: number | null = null;
    const tick = (now: number) => {
      if (last !== null) elapsed.current += Math.max(0, now - last) * speedRef.current;
      last = now;
      const progress = Math.min(1, elapsed.current / durationMs);
      const distance = progress * path.length;
      const camera = cameraAt(path, distance);
      if (camera) map.jumpTo(camera);
      callbacks.current.onProgress(distance);
      if (progress >= 1) {
        callbacks.current.onFinish();
        return;
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [map, styleVersion, status, path, durationMs]);

  return null;
}
