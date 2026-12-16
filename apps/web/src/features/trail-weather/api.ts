import { z } from 'zod';

import { apiFetch } from '@/lib/api';

const hourlySchema = z.object({
  time: z.string(),
  temperature_c: z.number().nullable(),
  apparent_temperature_c: z.number().nullable(),
  precipitation_mm: z.number().nullable(),
  precipitation_probability_pct: z.number().nullable(),
  wind_speed_kmh: z.number().nullable(),
  wind_gusts_kmh: z.number().nullable(),
  weather_code: z.number().nullable(),
  cape_jkg: z.number().nullable(),
  snow_depth_cm: z.number().nullable(),
  is_day: z.boolean().nullable(),
});
export type WeatherHour = z.infer<typeof hourlySchema>;

const dailySchema = z.object({
  temperature_min_c: z.number().nullable(),
  temperature_max_c: z.number().nullable(),
  precipitation_sum_mm: z.number().nullable(),
  wind_gusts_max_kmh: z.number().nullable(),
  sunrise: z.string().nullable(),
  sunset: z.string().nullable(),
});

const pointSchema = z.object({
  kind: z.enum(['start', 'highest', 'end']),
  name: z.string().nullable(),
  lon: z.number(),
  lat: z.number(),
  ele_m: z.number().nullable(),
  hourly: z.array(hourlySchema),
  daily: dailySchema,
  freezing_level_m: z.number().nullable(),
});
export type WeatherPoint = z.infer<typeof pointSchema>;

const sourceSchema = z.object({
  id: z.string(),
  name: z.string(),
  attribution: z.string(),
  url: z.string(),
});

/** Who gave the forecast; `sources` lists each provider when values come from several. */
const providerSchema = sourceSchema.extend({ sources: z.array(sourceSchema).nullish() });

/** `GET /api/v1/trails/{slug}/weather?date=YYYY-MM-DD`: every missing value is `null`. */
export const weatherSchema = z.object({
  date: z.string(),
  provider: providerSchema,
  generated_at: z.string().nullable(),
  fetched_at: z.string(),
  stale: z.boolean(),
  points: z.array(pointSchema),
});
export type TrailWeather = z.infer<typeof weatherSchema>;

export function weatherKey(slug: string, date: string) {
  return ['trail-weather', slug, date] as const;
}

export function fetchWeather(
  slug: string,
  date: string,
  signal?: AbortSignal,
): Promise<TrailWeather> {
  return apiFetch(
    `/api/v1/trails/${encodeURIComponent(slug)}/weather?date=${encodeURIComponent(date)}`,
    { schema: weatherSchema, signal },
  );
}

const weekDaySchema = z.object({
  date: z.string(),
  point: z.enum(['highest', 'start']),
  /** WMO code near noon; an older API leaves it out. */
  weather_code: z.number().nullish(),
  temperature_min_c: z.number().nullable(),
  temperature_max_c: z.number().nullable(),
  precipitation_sum_mm: z.number().nullable(),
  wind_gusts_max_kmh: z.number().nullable(),
  thunderstorm_hours: z.number().nullable(),
  freezing_level_min_m: z.number().nullable(),
  flags: z.array(z.enum(['precipitation', 'wind', 'thunderstorm', 'freezing'])),
});
export type WeekDay = z.infer<typeof weekDaySchema>;
export type WeekFlag = WeekDay['flags'][number];

/** `GET /api/v1/trails/{slug}/weather/week`: seven days at the highest point (or the start). */
export const weekSchema = z.object({
  provider: providerSchema,
  generated_at: z.string().nullable(),
  fetched_at: z.string(),
  stale: z.boolean(),
  days: z.array(weekDaySchema),
});
export type WeekWeather = z.infer<typeof weekSchema>;

export function weekKey(slug: string) {
  return ['trail-weather-week', slug] as const;
}

export function fetchWeek(slug: string, signal?: AbortSignal): Promise<WeekWeather> {
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}/weather/week`, {
    schema: weekSchema,
    signal,
  });
}

const pointDaySchema = z.object({
  date: z.string(),
  weather_code: z.number().nullable(),
  temperature_min_c: z.number().nullable(),
  temperature_max_c: z.number().nullable(),
});
export type PointDay = z.infer<typeof pointDaySchema>;

/** `GET /api/v1/weather/point?lat=&lon=`: seven days for a point in Romania. */
export const pointWeatherSchema = z.object({
  lat: z.number(),
  lon: z.number(),
  place: z
    .object({
      name: z.string(),
      category: z.enum(['peak', 'place']),
      distance_m: z.number(),
    })
    .nullable(),
  provider: providerSchema,
  generated_at: z.string().nullable(),
  fetched_at: z.string(),
  stale: z.boolean(),
  days: z.array(pointDaySchema),
});
export type PointWeather = z.infer<typeof pointWeatherSchema>;

/** The key rounds the point to 0.02°, like the cache of the API, so a tiny pan reuses the data. */
export function pointWeatherKey(lat: number, lon: number) {
  return ['point-weather', lat.toFixed(2), lon.toFixed(2)] as const;
}

export function fetchPointWeather(
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<PointWeather> {
  const query = new URLSearchParams({ lat: lat.toFixed(4), lon: lon.toFixed(4) });
  return apiFetch(`/api/v1/weather/point?${query.toString()}`, {
    schema: pointWeatherSchema,
    signal,
  });
}
