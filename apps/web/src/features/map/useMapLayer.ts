'use client';

import { GROUP_METADATA_KEY } from '@montaro/map-style';
import type { LayerSpecification, SourceSpecification } from 'maplibre-gl';
import { useEffect, useRef } from 'react';

import { useMap } from './MapContext';

type WithOptionalSource<T> = T extends { source: string }
  ? Omit<T, 'source'> & { source?: string }
  : T;

/** A layer whose `source` defaults to the source added by `useMapLayer`. */
export type MapLayerInput = WithOptionalSource<LayerSpecification>;

export interface UseMapLayerOptions {
  /** Id of the source; also the default `source` of the layers. */
  id: string;
  source: SourceSpecification;
  layers: MapLayerInput[];
  /** Layer group (see `@montaro/map-style` groups), stored in each layer's metadata. */
  group: string;
  /** Layers are inserted below this layer, when the style has it. */
  beforeId?: string;
}

function withDefaults(layer: MapLayerInput, sourceId: string, group: string): LayerSpecification {
  const metadata = {
    ...(layer.metadata as Record<string, unknown> | undefined),
    [GROUP_METADATA_KEY]: group,
  };
  if (layer.type === 'background') return { ...layer, metadata };
  return { ...layer, source: layer.source ?? sourceId, metadata } as LayerSpecification;
}

/**
 * Adds a source and its layers to the map, adds them again after every style change (theme, language)
 * and removes them on unmount. The source and layers are read when the style loads; to change the
 * data of a GeoJSON source, use `map.getSource(id).setData(...)`.
 */
export function useMapLayer({ id, source, layers, group, beforeId }: UseMapLayerOptions): void {
  const { map, styleVersion } = useMap();
  const spec = useRef({ source, layers, beforeId });
  spec.current = { source, layers, beforeId };

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const current = spec.current;
    const added = current.layers.map((layer) => withDefaults(layer, id, group));
    if (!map.getSource(id)) map.addSource(id, current.source);
    const before =
      current.beforeId && map.getLayer(current.beforeId) ? current.beforeId : undefined;
    for (const layer of added) {
      if (!map.getLayer(layer.id)) map.addLayer(layer, before);
    }
    return () => {
      try {
        for (const layer of [...added].reverse()) {
          if (map.getLayer(layer.id)) map.removeLayer(layer.id);
        }
        if (map.getSource(id)) map.removeSource(id);
      } catch {
        // The map was already removed together with its style.
      }
    };
  }, [map, styleVersion, id, group]);
}
