'use client';

import { GROUP_METADATA_KEY } from '@montaro/map-style';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useState } from 'react';

import { useMap } from '@/features/map';
import { openArchive, registerWeatherProtocol, weatherTileTemplate } from '../weather/pmtiles';
import { SNOW_CONFIGURED, type SnowSource, useSnowIndex } from './config';

const SOURCE_ID = 'snow-cover';
const LAYER_ID = 'snow-cover-layer';
/** The snow goes over the base map and relief, under trails, points and every label. */
const ABOVE_SNOW = new Set(['trails', 'trail_labels', 'trailheads', 'pois']);
const REVEAL_TIMEOUT_MS = 8000;

function beforeId(map: MapLibreMap): string | undefined {
  for (const layer of map.getStyle().layers) {
    const group = (layer.metadata as Record<string, unknown> | undefined)?.[GROUP_METADATA_KEY];
    if (layer.type === 'symbol' || (typeof group === 'string' && ABOVE_SNOW.has(group))) {
      return layer.id;
    }
  }
  return undefined;
}

function removeSnow(map: MapLibreMap): void {
  try {
    if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID);
    if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
  } catch {
    // The map was already removed together with its style.
  }
}

export type SnowStatus = 'off' | 'loading' | 'shown' | 'error';

export interface SnowState {
  /** `pending` while the index loads, `unavailable` when there is no snow image to show. */
  config: 'pending' | 'unavailable' | 'ready';
  source: SnowSource | null;
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  status: SnowStatus;
}

/**
 * The snow layer (#714), off at first: the satellite estimate of the latest good image, drawn as a
 * raster read straight from its PMTiles file. A file that cannot be read shows as an error, never
 * as an empty layer that looks like „no snow”. Not-known pixels (clouds) are drawn in the tiles.
 */
export function useSnow(): SnowState {
  const { map, styleVersion } = useMap();
  const query = useSnowIndex();
  const source = query.data ?? null;
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState<SnowStatus>('off');
  const fileUrl = source?.fileUrl ?? null;
  const attribution = source?.index.attribution ?? null;
  const active = enabled && fileUrl !== null && attribution !== null;

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    if (!active || !fileUrl) {
      removeSnow(map);
      setStatus('off');
      return;
    }
    let cancelled = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    setStatus('loading');
    const onData = (event: { sourceId?: string }) => {
      if (event.sourceId === SOURCE_ID && map.isSourceLoaded(SOURCE_ID)) reveal();
    };
    function reveal() {
      if (cancelled || !map) return;
      map.off('sourcedata', onData);
      clearTimeout(timeout);
      setStatus('shown');
    }
    Promise.all([registerWeatherProtocol(), openArchive(fileUrl)])
      .then(([, archive]) => {
        if (cancelled) return;
        removeSnow(map);
        const { minZoom, maxZoom, bounds } = archive.header;
        map.addSource(SOURCE_ID, {
          type: 'raster',
          tiles: [weatherTileTemplate(fileUrl)],
          tileSize: 256,
          minzoom: minZoom,
          maxzoom: maxZoom,
          bounds,
          attribution,
        });
        map.addLayer(
          {
            id: LAYER_ID,
            type: 'raster',
            source: SOURCE_ID,
            // The colours and their transparency are in the tiles; hatching stays crisp.
            paint: { 'raster-opacity': 1, 'raster-resampling': 'nearest' },
          },
          beforeId(map),
        );
        map.on('sourcedata', onData);
        timeout = setTimeout(reveal, REVEAL_TIMEOUT_MS);
        if (map.isSourceLoaded(SOURCE_ID)) reveal();
      })
      .catch(() => {
        if (cancelled) return;
        removeSnow(map);
        setStatus('error');
      });
    return () => {
      cancelled = true;
      map.off('sourcedata', onData);
      clearTimeout(timeout);
      removeSnow(map);
    };
  }, [map, styleVersion, active, fileUrl, attribution]);

  // Tiles that fail later (network, storage) make the layer an error too.
  useEffect(() => {
    if (!map) return;
    const onError = (event: { sourceId?: string }) => {
      if (event.sourceId === SOURCE_ID) setStatus('error');
    };
    map.on('error', onError);
    return () => {
      map.off('error', onError);
    };
  }, [map]);

  const config: SnowState['config'] = !SNOW_CONFIGURED
    ? 'unavailable'
    : query.isPending
      ? 'pending'
      : source
        ? 'ready'
        : 'unavailable';

  return { config, source, enabled, setEnabled, status: active ? status : 'off' };
}
