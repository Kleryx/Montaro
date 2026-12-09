'use client';

import { WEATHER_LAYERS, type WeatherLayerName } from '@montaro/map-style';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { apiFetch } from '@/lib/api';

/** `weather` from `GET /api/v1/map/config` (#646): the ECMWF run, the legends and the hours. */
const legendStopSchema = z.object({
  value: z.number(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  opacity: z.number(),
});

const weatherLayerSchema = z.object({
  unit: z.string(),
  legend: z.array(legendStopSchema).min(1),
  period_hours: z.number().nullable().optional(),
});

const weatherHourSchema = z.object({
  step: z.number(),
  valid_time: z.string(),
  sources: z.record(z.string(), z.string()),
});

export const weatherSchema = z.object({
  run: z.string().nullable(),
  attribution: z.string(),
  attribution_url: z.string().nullable().optional(),
  grid_km: z.number().nullable().optional(),
  layers: z.record(z.string(), weatherLayerSchema),
  hours: z.array(weatherHourSchema),
});

/** An older API without `weather` gives `null`: no forecast, never an empty layer. */
const configSchema = z.object({ weather: weatherSchema.nullable().optional() });

export type WeatherConfig = z.infer<typeof weatherSchema>;
export type WeatherLegendStop = z.infer<typeof legendStopSchema>;
export type WeatherLayerConfig = z.infer<typeof weatherLayerSchema>;
export type WeatherHour = z.infer<typeof weatherHourSchema>;

/** The weather the map can show: at least one known layer and one hour, else `null`. */
export interface WeatherData {
  run: string;
  attribution: string;
  gridKm: number | null;
  layers: Partial<Record<WeatherLayerName, WeatherLayerConfig>>;
  hours: WeatherHour[];
}

/** An hour stays usable for this long after its time, like in the API (`PAST_GRACE`). */
const PAST_GRACE_MS = 3 * 3600_000;

export function toWeatherData(raw: WeatherConfig | null | undefined, now = Date.now()) {
  if (!raw?.run) return null;
  const layers: WeatherData['layers'] = {};
  for (const name of WEATHER_LAYERS) {
    const layer = raw.layers[name];
    if (layer) layers[name] = layer;
  }
  const hours = raw.hours
    .filter((hour) => {
      const time = Date.parse(hour.valid_time);
      return Number.isFinite(time) && time >= now - PAST_GRACE_MS;
    })
    .sort((a, b) => Date.parse(a.valid_time) - Date.parse(b.valid_time));
  const usable = WEATHER_LAYERS.some(
    (name) => layers[name] && hours.some((hour) => hour.sources[name]),
  );
  if (!usable) return null;
  return {
    run: raw.run,
    attribution: raw.attribution,
    gridKm: raw.grid_km ?? null,
    layers,
    hours,
  } satisfies WeatherData;
}

export const WEATHER_CONFIG_KEY = ['map', 'config', 'weather'] as const;

/** The weather part of the map configuration; the API keeps the index for 2 minutes. */
export function useWeatherConfig() {
  return useQuery({
    queryKey: WEATHER_CONFIG_KEY,
    queryFn: ({ signal }) => apiFetch('/api/v1/map/config', { schema: configSchema, signal }),
    select: (data) => toWeatherData(data.weather),
    staleTime: 5 * 60_000,
    refetchInterval: 30 * 60_000,
  });
}
