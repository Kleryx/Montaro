'use client';

import {
  GROUP_METADATA_KEY,
  WEATHER_LAYER_ID,
  WEATHER_LAYERS,
  WEATHER_OPACITY,
  WEATHER_SOURCE_ID,
  weatherLayer,
  type WeatherLayerName,
} from '@montaro/map-style';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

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

/**
 * Each forecast hour gets its own source and layer (`weather-<n>`): the next hour is added hidden,
 * shown once its tiles are loaded, and only then the previous one is removed, so the map never
 * flashes between hours (#648, the double buffer of MapLibre's „Animate a series of images”).
 */
function frameIds(n: number) {
  return { source: `${WEATHER_SOURCE_ID}-${n}`, layer: `${WEATHER_LAYER_ID}-${n}` };
}

function isWeatherSource(id: string | undefined): boolean {
  return id === WEATHER_SOURCE_ID || Boolean(id?.startsWith(`${WEATHER_SOURCE_ID}-`));
}

/** Removes every weather frame except `keep`. */
function removeWeather(map: MapLibreMap, keep?: number): void {
  try {
    const kept = keep === undefined ? null : frameIds(keep);
    for (const layer of [...map.getStyle().layers]) {
      if (layer.type === 'raster' && isWeatherSource(layer.source) && layer.id !== kept?.layer) {
        map.removeLayer(layer.id);
      }
    }
    for (const id of Object.keys(map.getStyle().sources)) {
      if (isWeatherSource(id) && id !== kept?.source) map.removeSource(id);
    }
  } catch {
    // The map was already removed together with its style.
  }
}

/** How long each forecast hour stays on the map while the animation plays. */
export const FRAME_MS = 1000;
/** A frame whose tiles never report loaded is shown anyway after this long. */
const FRAME_TIMEOUT_MS = 8000;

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
  /** The forecast animation (#648): hour after hour, then from the start again. */
  playing: boolean;
  /** `false` with `prefers-reduced-motion`: only the manual hour slider is offered. */
  canPlay: boolean;
  setPlaying: (playing: boolean) => void;
}

/**
 * The chosen weather layer (one at a time, none at first) and forecast hour, drawn on the map as a
 * semi-transparent raster read straight from the PMTiles file of that hour. A file that cannot be
 * read shows as an error, never as an empty layer that looks like fair weather.
 */
export function useWeather(): WeatherState {
  const { map, styleVersion, reducedMotion } = useMap();
  const query = useWeatherConfig();
  const data = query.data ?? null;
  const [layer, setLayer] = useState<WeatherLayerName | null>(null);
  const [chosenTime, setChosenTime] = useState<string | null>(null);
  const [status, setStatus] = useState<WeatherStatus>('off');
  const [playing, setPlaying] = useState(false);
  const frame = useRef(0);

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
    let revealed = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const n = ++frame.current;
    const ids = frameIds(n);
    setStatus('loading');
    const onData = (event: { sourceId?: string }) => {
      if (event.sourceId === ids.source && map.isSourceLoaded(ids.source)) reveal();
    };
    // The previous hour stays on the map until this one has its tiles, so the map does not flash.
    function reveal() {
      if (cancelled || revealed || !map) return;
      revealed = true;
      map.off('sourcedata', onData);
      clearTimeout(timeout);
      if (map.getLayer(ids.layer)) {
        map.setPaintProperty(ids.layer, 'raster-opacity', WEATHER_OPACITY);
      }
      removeWeather(map, n);
      setStatus('shown');
    }
    Promise.all([registerWeatherProtocol(), openArchive(url)])
      .then(([, archive]) => {
        if (cancelled) return;
        const { minZoom, maxZoom, bounds } = archive.header;
        map.addSource(ids.source, {
          type: 'raster',
          tiles: [weatherTileTemplate(url)],
          tileSize: 256,
          minzoom: minZoom,
          maxzoom: maxZoom,
          bounds,
        });
        const spec = weatherLayer(attribution);
        map.addLayer(
          {
            ...spec,
            id: ids.layer,
            source: ids.source,
            paint: { ...spec.paint, 'raster-opacity': 0 },
          } as never,
          beforeId(map),
        );
        map.on('sourcedata', onData);
        timeout = setTimeout(reveal, FRAME_TIMEOUT_MS);
        if (map.isSourceLoaded(ids.source)) reveal();
      })
      .catch(() => {
        if (cancelled) return;
        removeWeather(map);
        setStatus('error');
      });
    return () => {
      cancelled = true;
      map.off('sourcedata', onData);
      clearTimeout(timeout);
      // A frame replaced before it was shown goes away; a shown one stays until the next is ready.
      if (!revealed) {
        try {
          if (map.getLayer(ids.layer)) map.removeLayer(ids.layer);
          if (map.getSource(ids.source)) map.removeSource(ids.source);
        } catch {
          // The map was already removed together with its style.
        }
      }
    };
  }, [map, styleVersion, url, attribution]);

  // The animation: once an hour is on the map, the next one follows after `FRAME_MS`. Its file is
  // opened ahead, so the next frame starts from a warm archive.
  const canPlay = !reducedMotion && hours.length > 1;
  const isPlaying = playing && canPlay && activeLayer !== null;
  const nextHour = hour ? hours[(hours.indexOf(hour) + 1) % hours.length] : undefined;
  const nextUrl = activeLayer && nextHour ? (nextHour.sources[activeLayer] ?? null) : null;
  useEffect(() => {
    if (!isPlaying || status !== 'shown' || !nextHour) return;
    if (nextUrl) void openArchive(nextUrl).catch(() => undefined);
    const timer = setTimeout(() => setChosenTime(nextHour.valid_time), FRAME_MS);
    return () => clearTimeout(timer);
  }, [isPlaying, status, nextHour, nextUrl]);

  // An error stops the animation, so it does not keep trying hour after hour.
  useEffect(() => {
    if (status === 'error') setPlaying(false);
  }, [status]);

  // Tiles that fail later (network, storage) make the layer an error too.
  useEffect(() => {
    if (!map) return;
    const onError = (event: { sourceId?: string }) => {
      if (isWeatherSource(event.sourceId)) setStatus('error');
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

  // Moving the slider by hand pauses the animation at that hour.
  const setHour = useCallback((validTime: string) => {
    setPlaying(false);
    setChosenTime(validTime);
  }, []);
  const chooseLayer = useCallback((next: WeatherLayerName | null) => {
    if (next === null) setPlaying(false);
    setLayer(next);
  }, []);

  return {
    config: query.isPending ? 'pending' : data ? 'ready' : 'unavailable',
    data,
    available,
    layer: activeLayer,
    setLayer: chooseLayer,
    hours,
    hour,
    setHour,
    status: activeLayer ? status : 'off',
    playing: isPlaying,
    canPlay,
    setPlaying,
  };
}
