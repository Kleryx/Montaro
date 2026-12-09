'use client';

import {
  GROUP_METADATA_KEY,
  WEATHER_LAYER_ID,
  WEATHER_LAYERS,
  WEATHER_SOURCE_ID,
  weatherLayer,
  type WeatherLayerName,
} from '@montaro/map-style';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useMap } from '@/features/map';
import { useWeatherConfig, type WeatherData, type WeatherHour } from './config';
import { openArchive, registerWeatherProtocol, weatherTileTemplate } from './pmtiles';

/** The weather goes over the base map and relief, under trails, points and every label. */
const ABOVE_WEATHER = new Set(['trails', 'trail_labels', 'trailheads', 'pois']);

function beforeId(map: MapLibreMap): string | undefined {
  for (const layer of map.getStyle().layers) {
    const group = (layer.metadata as Record<string, unknown> | undefined)?.[GROUP_METADATA_KEY];
    if (layer.type === 'symbol' || (typeof group === 'string' && ABOVE_WEATHER.has(group))) {
      return layer.id;
    }
  }
  return undefined;
}

function removeWeather(map: MapLibreMap): void {
  try {
    if (map.getLayer(WEATHER_LAYER_ID)) map.removeLayer(WEATHER_LAYER_ID);
    if (map.getSource(WEATHER_SOURCE_ID)) map.removeSource(WEATHER_SOURCE_ID);
  } catch {
    // The map was already removed together with its style.
  }
}

/** The hour closest to now among those that have the layer. */
function defaultHour(hours: WeatherHour[], now = Date.now()): WeatherHour | undefined {
  let best: WeatherHour | undefined;
  for (const hour of hours) {
    const distance = Math.abs(Date.parse(hour.valid_time) - now);
    if (!best || distance < Math.abs(Date.parse(best.valid_time) - now)) best = hour;
  }
  return best;
}

export type WeatherStatus = 'off' | 'loading' | 'shown' | 'error';

export interface WeatherState {
  /** `pending` while the configuration loads, `unavailable` when there is no forecast now. */
  config: 'pending' | 'unavailable' | 'ready';
  data: WeatherData | null;
  /** The layers that have at least one hour, in selector order. */
  available: WeatherLayerName[];
  layer: WeatherLayerName | null;
  setLayer: (layer: WeatherLayerName | null) => void;
  /** The hours of the chosen layer and the chosen one. */
  hours: WeatherHour[];
  hour: WeatherHour | null;
  setHour: (validTime: string) => void;
  status: WeatherStatus;
}

/**
 * The chosen weather layer (one at a time, none at first) and forecast hour, drawn on the map as a
 * semi-transparent raster read straight from the PMTiles file of that hour. A file that cannot be
 * read shows as an error, never as an empty layer that looks like fair weather.
 */
export function useWeather(): WeatherState {
  const { map, styleVersion } = useMap();
  const query = useWeatherConfig();
  const data = query.data ?? null;
  const [layer, setLayer] = useState<WeatherLayerName | null>(null);
  const [chosenTime, setChosenTime] = useState<string | null>(null);
  const [status, setStatus] = useState<WeatherStatus>('off');

  const available = useMemo(
    () =>
      data
        ? WEATHER_LAYERS.filter(
            (name) => data.layers[name] && data.hours.some((hour) => hour.sources[name]),
          )
        : [],
    [data],
  );
  const activeLayer = layer && available.includes(layer) ? layer : null;
  const hours = useMemo(
    () => (data && activeLayer ? data.hours.filter((hour) => hour.sources[activeLayer]) : []),
    [data, activeLayer],
  );
  const hour = hours.find((item) => item.valid_time === chosenTime) ?? defaultHour(hours) ?? null;
  const url = activeLayer && hour ? (hour.sources[activeLayer] ?? null) : null;
  const attribution = data?.attribution ?? null;

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    if (!url || !attribution) {
      removeWeather(map);
      setStatus('off');
      return;
    }
    let cancelled = false;
    setStatus('loading');
    // The previous hour stays on the map until the new file answers, so the map does not flash.
    Promise.all([registerWeatherProtocol(), openArchive(url)])
      .then(([, archive]) => {
        if (cancelled) return;
        removeWeather(map);
        const { minZoom, maxZoom, bounds } = archive.header;
        map.addSource(WEATHER_SOURCE_ID, {
          type: 'raster',
          tiles: [weatherTileTemplate(url)],
          tileSize: 256,
          minzoom: minZoom,
          maxzoom: maxZoom,
          bounds,
        });
        map.addLayer(weatherLayer(attribution), beforeId(map));
        setStatus('shown');
      })
      .catch(() => {
        if (cancelled) return;
        removeWeather(map);
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [map, styleVersion, url, attribution]);

  // Tiles that fail later (network, storage) make the layer an error too.
  useEffect(() => {
    if (!map) return;
    const onError = (event: { sourceId?: string }) => {
      if (event.sourceId === WEATHER_SOURCE_ID) setStatus('error');
    };
    map.on('error', onError);
    return () => {
      map.off('error', onError);
    };
  }, [map]);

  useEffect(() => {
    if (!map) return;
    return () => removeWeather(map);
  }, [map]);

  const setHour = useCallback((validTime: string) => setChosenTime(validTime), []);

  return {
    config: query.isPending ? 'pending' : data ? 'ready' : 'unavailable',
    data,
    available,
    layer: activeLayer,
    setLayer,
    hours,
    hour,
    setHour,
    status: activeLayer ? status : 'off',
  };
}
