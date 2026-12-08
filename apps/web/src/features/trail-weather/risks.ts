import type { TrailWeather, WeatherHour, WeatherPoint } from './api';

/** When a mountain weather risk is shown; each limit itself triggers the message. */
export const MOUNTAIN_RISK_THRESHOLDS = {
  /** WMO codes of thunderstorms (with or without hail). */
  stormCodes: [95, 96, 99],
  /** Convective energy, together with the precipitation probability below. */
  stormCapeJkg: 1000,
  stormProbabilityPct: 40,
  /** Gusts at the highest point. */
  gustsKmh: 60,
  /** Apparent temperature at any point. */
  apparentTemperatureC: -10,
  /** Modelled snow depth at the highest point. */
  snowDepthCm: 10,
} as const;

const HOUR_MS = 3_600_000;

export type MountainRisk =
  | { kind: 'freezing'; severity: 'warning'; freezingLevelM: number; maxEleM: number }
  | { kind: 'storm'; severity: 'critical'; from: string; to: string }
  | { kind: 'gusts'; severity: 'warning'; gustsKmh: number }
  | { kind: 'cold'; severity: 'warning'; apparentC: number }
  | { kind: 'snow'; severity: 'info'; depthCm: number };

function present(values: (number | null)[]): number[] {
  return values.filter((value): value is number => value !== null);
}

function isStormHour(hour: WeatherHour): boolean {
  const t = MOUNTAIN_RISK_THRESHOLDS;
  if (
    hour.weather_code !== null &&
    (t.stormCodes as readonly number[]).includes(hour.weather_code)
  ) {
    return true;
  }
  return (
    hour.cape_jkg !== null &&
    hour.precipitation_probability_pct !== null &&
    hour.cape_jkg >= t.stormCapeJkg &&
    hour.precipitation_probability_pct >= t.stormProbabilityPct
  );
}

const HAS_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/;

/** One hour later: local times (`YYYY-MM-DDTHH:MM`) stay local, times with an offset go to UTC. */
function plusOneHour(time: string): string {
  if (HAS_OFFSET.test(time)) return new Date(Date.parse(time) + HOUR_MS).toISOString();
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(time);
  if (!match) return time;
  const [, date, hour, minute] = match;
  const at = new Date(`${date}T${hour}:${minute}:00Z`);
  return new Date(at.getTime() + HOUR_MS).toISOString().slice(0, 16);
}

/**
 * The storm hours of every point, merged into intervals of consecutive hours. An hourly value
 * covers its whole hour, so storms at 14:00, 15:00 and 16:00 make the interval 14:00–17:00.
 */
export function stormIntervals(points: WeatherPoint[]): { from: string; to: string }[] {
  const times = new Map<number, string>();
  for (const point of points) {
    for (const hour of point.hourly) {
      if (!isStormHour(hour)) continue;
      const at = Date.parse(HAS_OFFSET.test(hour.time) ? hour.time : `${hour.time}Z`);
      if (!Number.isNaN(at)) times.set(at, hour.time);
    }
  }
  const sorted = [...times.keys()].sort((a, b) => a - b);
  const intervals: { from: string; to: string }[] = [];
  let start: number | null = null;
  let previous: number | null = null;
  const close = () => {
    if (start === null || previous === null) return;
    intervals.push({
      from: times.get(start) as string,
      to: plusOneHour(times.get(previous) as string),
    });
  };
  for (const at of sorted) {
    if (previous !== null && at - previous === HOUR_MS) {
      previous = at;
      continue;
    }
    close();
    start = at;
    previous = at;
  }
  close();
  return intervals;
}

/**
 * The mountain risks of a forecast, worst first. Missing values never trigger a message, and
 * no message at all says nothing about the trail.
 */
export function mountainRisks(weather: TrailWeather, maxEleM: number | null): MountainRisk[] {
  const t = MOUNTAIN_RISK_THRESHOLDS;
  const risks: MountainRisk[] = [];
  const highest = weather.points.find((point) => point.kind === 'highest') ?? null;

  for (const interval of stormIntervals(weather.points)) {
    risks.push({ kind: 'storm', severity: 'critical', ...interval });
  }

  const freezing = present(weather.points.map((point) => point.freezing_level_m));
  const tallest = maxEleM ?? highest?.ele_m ?? null;
  if (freezing.length > 0 && tallest !== null) {
    const level = Math.min(...freezing);
    if (level < tallest) {
      risks.push({
        kind: 'freezing',
        severity: 'warning',
        freezingLevelM: level,
        maxEleM: tallest,
      });
    }
  }

  const gusts = present(highest?.hourly.map((hour) => hour.wind_gusts_kmh) ?? []);
  if (gusts.length > 0 && Math.max(...gusts) >= t.gustsKmh) {
    risks.push({ kind: 'gusts', severity: 'warning', gustsKmh: Math.max(...gusts) });
  }

  const apparent = present(
    weather.points.flatMap((point) => point.hourly.map((hour) => hour.apparent_temperature_c)),
  );
  if (apparent.length > 0 && Math.min(...apparent) <= t.apparentTemperatureC) {
    risks.push({ kind: 'cold', severity: 'warning', apparentC: Math.min(...apparent) });
  }

  const snow = present(highest?.hourly.map((hour) => hour.snow_depth_cm) ?? []);
  if (snow.length > 0 && Math.max(...snow) >= t.snowDepthCm) {
    risks.push({ kind: 'snow', severity: 'info', depthCm: Math.max(...snow) });
  }

  return risks;
}
