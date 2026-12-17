'use client';

import {
  BoltIcon,
  DropIcon,
  MountainIcon,
  SnowflakeIcon,
  SunriseIcon,
  WindIcon,
} from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { fetchWeather, type WeatherHour, type WeatherPoint, weatherKey } from '../trail-weather/api';
import { MountainRisks } from '../trail-weather/MountainRisks';
import { MOUNTAIN_RISK_THRESHOLDS } from '../trail-weather/risks';
import { TemperatureBadge, temperatureColor } from '../trail-weather/temperature-scale';
import { formatHourMinute } from '../trail-weather/time';
import { WeatherIcon } from '../trail-weather/WeatherIcon';
import { describeCode } from '../trail-weather/wmo';
import { pointWeather } from './client';
import { type Tour } from './schemas';
import { useTourCopy } from './ToursPage';
import { TourWeatherCharts } from './TourWeatherCharts';

/** The day of the tour in Romania, `YYYY-MM-DD`. */
function romaniaDay(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(iso));
}

const max = (values: (number | null)[]): number | null => {
  const known = values.filter((v): v is number => v !== null && Number.isFinite(v));
  return known.length ? Math.max(...known) : null;
};

const round = (value: number | null) => (value === null ? null : Math.round(value));

function isStormHour(hour: WeatherHour): boolean {
  const t = MOUNTAIN_RISK_THRESHOLDS;
  if (hour.weather_code !== null && (t.stormCodes as readonly number[]).includes(hour.weather_code))
    return true;
  return (
    hour.cape_jkg !== null &&
    hour.precipitation_probability_pct !== null &&
    hour.cape_jkg >= t.stormCapeJkg &&
    hour.precipitation_probability_pct >= t.stormProbabilityPct
  );
}

/** The hour of a forecast time in Romania (0–23). */
function hourOf(time: string): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Bucharest',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(time)),
  );
}

/** The most frequent weather code of the daylight hours: the picture of the day. */
function dayCode(hours: WeatherHour[]): number | null {
  const counts = new Map<number, number>();
  for (const h of hours) {
    if (h.weather_code === null || h.is_day === false) continue;
    counts.set(h.weather_code, (counts.get(h.weather_code) ?? 0) + 1);
  }
  let best: number | null = null;
  let seen = 0;
  for (const [code, n] of counts) if (n > seen || (n === seen && best !== null && code > best)) {
    best = code;
    seen = n;
  }
  return best;
}

function Temp({ value }: { value: number | null }) {
  const rounded = round(value);
  return (
    <TemperatureBadge celsius={value} fallback="-">
      {rounded}°
    </TemperatureBadge>
  );
}

/** Minimum on the left, maximum on the right, on one chip coloured from one to the other. */
function TempRange({ min, max: hi }: { min: number | null; max: number | null }) {
  const c = useTourCopy();
  const from = temperatureColor(min) ?? '#CBD5E1';
  const to = temperatureColor(hi) ?? '#CBD5E1';
  return (
    <span
      className="flex w-full min-w-28 items-center justify-between gap-3 rounded-full px-3 py-1 font-bold tabular-nums text-[#0F172A]"
      style={{ backgroundImage: `linear-gradient(90deg, ${from}, ${to})` }}
    >
      <span>
        <span className="mr-1 text-[0.7em] font-semibold opacity-70">{c.detail.weatherMinShort}</span>
        {min === null ? '-' : `${round(min)}°`}
      </span>
      <span>
        <span className="mr-1 text-[0.7em] font-semibold opacity-70">{c.detail.weatherMaxShort}</span>
        {hi === null ? '-' : `${round(hi)}°`}
      </span>
    </span>
  );
}

function Stat({
  icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-border bg-surface p-3">
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-md"
        style={{ backgroundColor: tone, color: '#0F172A' }}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-sm text-text-muted">{label}</p>
        <p className="text-lg leading-tight font-bold">{value}</p>
        {hint ? <p className="text-xs text-text-muted">{hint}</p> : null}
      </div>
    </div>
  );
}

/** The forecast at the start, the highest point and the finish of the tour's trail. */
function TrailForecast({ tour, slug }: { tour: Tour; slug: string }) {
  const c = useTourCopy();
  const tw = useTranslations('trail-weather');
  const day = romaniaDay(tour.start_at);
  const query = useQuery({
    queryKey: weatherKey(slug, day),
    queryFn: ({ signal }) => fetchWeather(slug, day, signal),
    retry: false,
  });

  if (query.isPending) return <p role="status">{c.detail.weatherLoading}</p>;
  if (query.isError || !query.data.points.length) return <PointForecast tour={tour} />;

  const weather = query.data;
  const points = weather.points;
  const top =
    points.find((p) => p.kind === 'highest') ?? points.find((p) => p.kind === 'start') ?? points[0]!;
  const all = points.flatMap((p) => p.hourly);
  const code = dayCode(top.hourly);
  const described = describeCode(code);
  const startHour = hourOf(tour.start_at);
  const hours = top.hourly.filter((h) => {
    const hour = hourOf(h.time);
    return hour >= Math.max(0, startHour - 1) && hour <= Math.min(23, startHour + 11);
  });

  const precipSum = max(points.map((p) => p.daily.precipitation_sum_mm));
  const precipChance = max(all.map((h) => h.precipitation_probability_pct));
  const gusts = max(points.map((p) => p.daily.wind_gusts_max_kmh));
  const wind = max(all.map((h) => h.wind_speed_kmh));
  const freezing = top.freezing_level_m;
  const snow = max(top.hourly.map((h) => h.snow_depth_cm));
  const stormHours = new Set(all.filter(isStormHour).map((h) => h.time)).size;
  const sunrise = formatHourMinute(top.daily.sunrise ?? '') ?? '-';
  const sunset = formatHourMinute(top.daily.sunset ?? '') ?? '-';
  const feels = top.hourly
    .map((h) => h.apparent_temperature_c)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const minFeels = feels.length ? Math.min(...feels) : null;

  const gustTone = gusts !== null && gusts >= 60 ? '#FDE2C8' : '#E3EEF9';
  const precipTone = precipSum !== null && precipSum > 0 ? '#D6E6FB' : '#EEF2F6';

  return (
    <div className="flex flex-col gap-4">
      {/* The day at a glance: the sky at the highest point, then the three points of the trail. */}
      <div className="flex flex-col gap-4 rounded-lg bg-gradient-to-br from-[#E8F1FB] to-[#F6F9FC] p-4 text-[#0F172A] sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          {described ? <WeatherIcon kind={described.icon} size={64} /> : null}
          <div>
            <p className="text-xl font-bold">
              {described ? tw(`codes.${described.key}`) : '-'}
            </p>
            {minFeels !== null ? (
              <p className="text-sm opacity-75">
                {c.detail.weatherFeels(`${Math.round(minFeels)}°`)}
              </p>
            ) : null}
          </div>
        </div>
        <ul className="grid flex-1 grid-cols-3 gap-2 sm:ml-auto sm:max-w-md">
          {points.map((p: WeatherPoint) => (
            <li key={p.kind} className="flex flex-col items-center gap-1 rounded-md bg-white/70 p-2">
              <span className="text-xs font-medium opacity-75">{c.detail.weatherAt[p.kind]}</span>
              <span className="text-xs opacity-60">
                {p.ele_m === null ? '-' : `${Math.round(p.ele_m)} m`}
              </span>
              <span className="flex w-full items-center text-sm">
                <TempRange min={p.daily.temperature_min_c} max={p.daily.temperature_max_c} />
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <Stat
          icon={<DropIcon />}
          tone={precipTone}
          label={c.detail.weatherPrecip}
          value={precipSum === null ? '-' : `${precipSum.toFixed(1)} mm`}
          hint={precipChance === null ? null : c.detail.weatherPrecipChance(String(Math.round(precipChance)))}
        />
        <Stat
          icon={<WindIcon />}
          tone={gustTone}
          label={c.detail.weatherGusts}
          value={gusts === null ? '-' : `${Math.round(gusts)} km/h`}
          hint={wind === null ? null : c.detail.weatherWind(String(Math.round(wind)))}
        />
        <Stat
          icon={<BoltIcon />}
          tone={stormHours > 0 ? '#F9D3CF' : '#EEF2F6'}
          label={c.detail.weatherStorm}
          value={stormHours > 0 ? c.detail.weatherStormHours(stormHours) : c.detail.weatherStormNone}
        />
        <Stat
          icon={<SnowflakeIcon />}
          tone="#DCEFFC"
          label={c.detail.weatherFreezing}
          value={freezing === null ? '-' : `${Math.round(freezing)} m`}
          hint={c.detail.weatherFreezingHint}
        />
        <Stat
          icon={<MountainIcon />}
          tone="#EEF2F6"
          label={c.detail.weatherSnow}
          value={snow === null ? '-' : `${Math.round(snow)} cm`}
        />
        <Stat icon={<SunriseIcon />} tone="#FFEFD2" label={c.detail.weatherSun} value={`${sunrise} – ${sunset}`} />
      </div>

      {hours.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium text-text-muted">
            {c.detail.weatherHours} ({top.ele_m === null ? '-' : `${Math.round(top.ele_m)} m`})
          </h3>
          <ol className="flex gap-1.5 overflow-x-auto pb-1">
            {hours.map((h) => {
              const kind = describeCode(h.weather_code);
              const chance = h.precipitation_probability_pct;
              return (
                <li
                  key={h.time}
                  className="flex min-w-16 flex-col items-center gap-1 rounded-md border border-border bg-surface px-2 py-2 text-sm"
                >
                  <span className="text-xs text-text-muted">{formatHourMinute(h.time) ?? '-'}</span>
                  {kind ? (
                    <WeatherIcon kind={kind.icon} size={28} />
                  ) : (
                    <span className="h-7">-</span>
                  )}
                  <Temp value={h.temperature_c} />
                  <span
                    className="inline-flex items-center gap-0.5 text-xs font-medium"
                    style={{ color: chance !== null && chance >= 40 ? '#1D5FB4' : undefined }}
                  >
                    <DropIcon size={12} />
                    {chance === null ? '-' : `${Math.round(chance)}%`}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-xs text-text-muted">
                    <WindIcon size={12} />
                    {h.wind_gusts_kmh === null ? '-' : Math.round(h.wind_gusts_kmh)}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}

      <TourWeatherCharts
        hours={top.hourly.filter((h) => {
          const hour = hourOf(h.time);
          return hour >= 6 && hour <= 21;
        })}
        band={[startHour, Math.min(21, startHour + 10)]}
        copy={c.detail.weatherCharts}
      />

      <MountainRisks weather={weather} maxEleM={top.ele_m} />

      <p className="text-xs text-text-muted">
        {weather.stale ? `${c.detail.weatherStale} ` : null}
        {c.detail.weatherSource(weather.provider.name)}
      </p>
    </div>
  );
}

/** Without a trail (or its forecast), the meeting point's temperatures only. */
function PointForecast({ tour }: { tour: Tour }) {
  const c = useTourCopy();
  const query = useQuery({
    queryKey: ['group-tours', tour.id, 'weather'],
    queryFn: ({ signal }) => pointWeather(tour.meeting_point.lat, tour.meeting_point.lon, signal),
    retry: false,
  });
  const found = query.data?.days.find((d) => d.date === romaniaDay(tour.start_at));
  const min = found?.temperature_min_c ?? null;
  const maxC = found?.temperature_max_c ?? null;
  const described = describeCode(found?.weather_code ?? null);
  if (query.isPending) return <p role="status">{c.detail.weatherLoading}</p>;
  if (min === null || maxC === null) return <p>{c.detail.weatherUnknown}</p>;
  return (
    <div className="flex items-center gap-3 rounded-lg bg-gradient-to-br from-[#E8F1FB] to-[#F6F9FC] p-4 text-[#0F172A]">
      {described ? <WeatherIcon kind={described.icon} size={48} /> : null}
      <span className="flex items-center gap-1 text-lg">
        <TempRange min={min} max={maxC} />
      </span>
    </div>
  );
}

export function TourWeather({ tour }: { tour: Tour }) {
  const c = useTourCopy();
  return (
    <section aria-labelledby="tour-weather" className="flex flex-col gap-3">
      <h2 id="tour-weather" className="text-xl font-semibold">
        {c.detail.weather}
      </h2>
      {tour.trail?.slug ? <TrailForecast tour={tour} slug={tour.trail.slug} /> : <PointForecast tour={tour} />}
    </section>
  );
}
