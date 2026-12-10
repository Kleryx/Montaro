'use client';

import { sunTimes } from '@montaro/geo';
import type { RasterTileSource } from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useMap, useMapConfig, useMapLayer } from '../map';
import { sunPosition } from './sunPosition';

/** Tiles of shade computed in the browser: `montaro-shadow://{z}/{x}/{y}?…` (#713). */
export const SHADOW_PROTOCOL = 'montaro-shadow';
export const SHADOW_GROUP = 'sun_shadow';
const SOURCE_ID = 'sun-shadow';
const LAYER_ID = 'sun-shadow';
/** Below this zoom a tile covers too much ground for shadows to mean anything on a slope. */
export const SHADOW_MIN_ZOOM = 9;
/** The terrain tiles stop at zoom 12; closer, MapLibre enlarges the zoom 12 shade. */
const MAX_ZOOM = 12;
const WORKERS = 3;
const TIME_ZONE = 'Europe/Bucharest';
export const STEP_MINUTES = 10;

const TILE_RE = /^montaro-shadow:\/\/(\d+)\/(\d+)\/(\d+)\?(.*)$/;

interface Pending {
  resolve: (data: ArrayBuffer) => void;
  reject: (error: Error) => void;
}

let pool: Worker[] = [];
let next = 0;
let lastId = 0;
const pending = new Map<number, Pending>();

function worker(): Worker {
  if (pool.length === 0) {
    pool = Array.from({ length: WORKERS }, () => {
      const instance = new Worker(new URL('./sunShadow.worker.ts', import.meta.url), {
        type: 'module',
      });
      instance.onmessage = (
        event: MessageEvent<{ id: number; data?: ArrayBuffer; error?: string }>,
      ) => {
        const { id, data, error } = event.data;
        const waiting = pending.get(id);
        if (!waiting) return;
        pending.delete(id);
        if (data) waiting.resolve(data);
        else waiting.reject(new Error(error ?? 'Shadow tile failed'));
      };
      return instance;
    });
  }
  const chosen = pool[next % pool.length]!;
  next += 1;
  return chosen;
}

let registered = false;

/** Lets MapLibre load `montaro-shadow://` tiles; safe to call more than once. */
async function registerShadowProtocol(): Promise<void> {
  if (registered) return;
  const { addProtocol } = await import('maplibre-gl');
  if (registered) return;
  registered = true;
  addProtocol(SHADOW_PROTOCOL, (params) => {
    const match = TILE_RE.exec(params.url);
    if (!match) return Promise.reject(new Error(`Bad shadow tile URL: ${params.url}`));
    const [, z, x, y, query] = match;
    const search = new URLSearchParams(query);
    const id = ++lastId;
    return new Promise<{ data: ArrayBuffer }>((resolve, reject) => {
      pending.set(id, { resolve: (data) => resolve({ data }), reject });
      worker().postMessage({
        id,
        template: search.get('t') ?? '',
        z: Number(z),
        x: Number(x),
        y: Number(y),
        azimuth: Number(search.get('az')),
        elevation: Number(search.get('el')),
      });
    });
  });
}

/** The tile URL template of the terrain source (its TileJSON), or `null` while it loads. */
function useTerrainTemplate(enabled: boolean): { template: string | null; failed: boolean } {
  const config = useMapConfig();
  const url = config.data?.sources.terrain;
  const [state, setState] = useState<{ template: string | null; failed: boolean }>({
    template: null,
    failed: false,
  });
  useEffect(() => {
    if (!enabled || typeof url !== 'string' || state.template) return;
    let cancelled = false;
    fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<{ tiles?: string[] }>;
      })
      .then((json) => {
        const template = json.tiles?.[0];
        if (!template) throw new Error('No tiles in the terrain TileJSON');
        if (!cancelled) setState({ template, failed: false });
      })
      .catch(() => {
        if (!cancelled) setState({ template: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, url, state.template]);
  return state;
}

export interface Day {
  sunrise: number;
  sunset: number;
}

/** Sunrise and sunset (ms) on a date (`YYYY-MM-DD`) at a place; `null` without both. */
export function dayAt(date: string, lat: number, lon: number): Day | null {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return null;
  // Midday in Romania, so the date is the same day there whatever the browser's time zone.
  const noon = new Date(Date.UTC(year, month - 1, day, 10));
  const times = sunTimes(noon, lat, lon, TIME_ZONE);
  if (!times.sunrise || !times.sunset) return null;
  return { sunrise: times.sunrise.getTime(), sunset: times.sunset.getTime() };
}

/** Today in Romania, as `YYYY-MM-DD`. */
export function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date());
}

export interface SunShadowState {
  /** The terrain source is configured: the layer can exist. */
  available: boolean;
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  date: string;
  setDate: (date: string) => void;
  /** Minutes after sunrise. */
  minute: number;
  setMinute: (minute: number) => void;
  day: Day | null;
  /** The terrain tiles could not be read. */
  failed: boolean;
  /** The URL template of the terrain tiles, once its TileJSON is read. */
  template: string | null;
}

/**
 * „Soare și umbră” (#713): the shade the relief casts at the chosen date and hour, computed in
 * the browser from the terrain tiles. Keep it above the panel so the shade stays when it closes.
 */
export function useSunShadow(): SunShadowState {
  const { map } = useMap();
  const config = useMapConfig();
  const available = Boolean(config.data?.sources.terrain);
  const [enabled, setEnabledState] = useState(false);
  const [date, setDate] = useState(today);
  const [minute, setMinute] = useState(0);
  const [centre, setCentre] = useState<{ lat: number; lng: number } | null>(null);
  const { template, failed } = useTerrainTemplate(enabled);

  const day = useMemo(() => (centre ? dayAt(date, centre.lat, centre.lng) : null), [date, centre]);

  const setEnabled = useCallback(
    (value: boolean) => {
      if (value && map) {
        const { lat, lng } = map.getCenter();
        setCentre({ lat, lng });
        // Now, when the sun is up; otherwise midday.
        const current = dayAt(today(), lat, lng);
        if (current) {
          const length = Math.floor((current.sunset - current.sunrise) / 60_000);
          const now = Math.round((Date.now() - current.sunrise) / 60_000);
          const start = now >= 0 && now <= length ? now : Math.round(length / 2);
          setMinute(start - (start % STEP_MINUTES));
        }
        setDate(today());
      }
      setEnabledState(value);
    },
    [map],
  );

  // A shorter day on another date: keep the hour inside it.
  useEffect(() => {
    if (!day) return;
    const length = Math.floor((day.sunset - day.sunrise) / 60_000);
    if (minute > length) setMinute(length - (length % STEP_MINUTES));
  }, [day, minute]);

  return {
    available,
    enabled: enabled && available,
    setEnabled,
    date,
    setDate,
    minute,
    setMinute,
    day,
    failed: enabled && failed,
    template,
  };
}

function tilesFor(template: string, azimuth: number, elevation: number): string[] {
  const query = new URLSearchParams({
    t: template,
    az: azimuth.toFixed(1),
    el: elevation.toFixed(1),
  });
  return [`${SHADOW_PROTOCOL}://{z}/{x}/{y}?${query.toString()}`];
}

/** Draws the shade while `state.enabled`; mount it once, next to the panel's owner. */
export function SunShadowLayer({ state }: { state: SunShadowState }) {
  if (!state.enabled || !state.day || !state.template) return null;
  return (
    <ShadowSource template={state.template} instant={state.day.sunrise + state.minute * 60_000} />
  );
}

function ShadowSource({ template, instant }: { template: string; instant: number }) {
  const { map, styleVersion } = useMap();
  const [ready, setReady] = useState(registered);
  useEffect(() => {
    void registerShadowProtocol().then(() => setReady(true));
  }, []);

  // The sun at the centre of the view: Romania is small enough for one sun for the whole map.
  const sun = useMemo(() => {
    const centre = map?.getCenter();
    return centre ? sunPosition(new Date(instant), centre.lat, centre.lng) : null;
  }, [map, instant]);

  // The slider moves often: wait until it rests before computing the tiles again.
  const [settled, setSettled] = useState(sun);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(sun), 250);
    return () => window.clearTimeout(timer);
  }, [sun]);

  if (!ready || !settled) return null;
  return (
    <ShadowLayer
      template={template}
      azimuth={settled.azimuth}
      elevation={settled.elevation}
      styleVersion={styleVersion}
    />
  );
}

function ShadowLayer({
  template,
  azimuth,
  elevation,
  styleVersion,
}: {
  template: string;
  azimuth: number;
  elevation: number;
  styleVersion: number;
}) {
  const { map } = useMap();
  useMapLayer({
    id: SOURCE_ID,
    source: {
      type: 'raster',
      tiles: tilesFor(template, azimuth, elevation),
      tileSize: 256,
      minzoom: SHADOW_MIN_ZOOM,
      maxzoom: MAX_ZOOM,
    },
    group: SHADOW_GROUP,
    // Over the relief and the ground, under roads, trails and names.
    beforeId: 'roads',
    layers: [
      {
        id: LAYER_ID,
        type: 'raster',
        minzoom: SHADOW_MIN_ZOOM,
        paint: { 'raster-opacity': 1, 'raster-fade-duration': 0, 'raster-resampling': 'linear' },
      },
    ],
  });

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    (map.getSource(SOURCE_ID) as RasterTileSource | undefined)?.setTiles(
      tilesFor(template, azimuth, elevation),
    );
  }, [map, styleVersion, template, azimuth, elevation]);

  return null;
}
