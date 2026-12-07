'use client';

import type { MapLayerMouseEvent } from 'maplibre-gl';
import { useEffect, useRef } from 'react';

import { useMap } from './MapContext';

/** Calls `handler` when one of `layerIds` is clicked; the event carries the clicked features. */
export function useMapClick(
  layerIds: readonly string[],
  handler: (event: MapLayerMouseEvent) => void,
): void {
  const { map } = useMap();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const key = layerIds.join('\n');

  useEffect(() => {
    if (!map || !key) return;
    const ids = key.split('\n');
    const listener = (event: MapLayerMouseEvent) => handlerRef.current(event);
    map.on('click', ids, listener);
    return () => {
      map.off('click', ids, listener);
    };
  }, [map, key]);
}

/**
 * Calls `handler` with the event while the pointer moves over one of `layerIds`, and with `null`
 * when it leaves them. The cursor becomes a pointer over the layers.
 */
export function useMapHover(
  layerIds: readonly string[],
  handler: (event: MapLayerMouseEvent | null) => void,
): void {
  const { map } = useMap();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const key = layerIds.join('\n');

  useEffect(() => {
    if (!map || !key) return;
    const ids = key.split('\n');
    const canvas = map.getCanvas();
    const onMove = (event: MapLayerMouseEvent) => {
      canvas.style.cursor = 'pointer';
      handlerRef.current(event);
    };
    const onLeave = () => {
      canvas.style.cursor = '';
      handlerRef.current(null);
    };
    map.on('mousemove', ids, onMove);
    map.on('mouseleave', ids, onLeave);
    return () => {
      map.off('mousemove', ids, onMove);
      map.off('mouseleave', ids, onLeave);
      canvas.style.cursor = '';
    };
  }, [map, key]);
}
