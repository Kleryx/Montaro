'use client';

import { type ReactNode, useId } from 'react';

import type { WeatherHour } from '../trail-weather/api';
import { formatHourMinute, localHourMinute } from '../trail-weather/time';

// Sized for a third of the page: three charts sit side by side, and 1 unit is about 1 px.
const W = 400;
const H = 220;
const L = 40;
const R = 10;
const T = 12;
const B = 192;

export interface ChartCopy {
  temperature: string;
  feels: string;
  precipitation: string;
  chance: string;
  wind: string;
  gusts: string;
  tourHours: string;
}

type Series = { values: (number | null)[]; color: string; dashed?: boolean; area?: boolean };

function hourOf(h: WeatherHour): number {
  return localHourMinute(h.time)?.hour ?? 0;
}

/** Breaks at every missing value: a gap is never drawn over. */
function paths(values: (number | null)[], x: (i: number) => number, y: (v: number) => number) {
  const parts: string[][] = [];
  let current: string[] = [];
  values.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) {
      if (current.length) parts.push(current);
      current = [];
    } else current.push(`${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  });
  if (current.length) parts.push(current);
  return parts;
}

/**
 * A smooth line through the points (monotone cubic, Fritsch–Carlson): it bends between hours but
 * never goes above or below the values themselves, so it shows no peak the forecast doesn't have.
 */
function smooth(pts: string[]): string {
  const p = pts.map((s) => s.split(',').map(Number) as [number, number]);
  if (p.length < 3) return `M${pts.join('L')}`;
  const n = p.length;
  const dx = p.slice(1).map((q, i) => q[0] - p[i]![0]);
  const m = p.slice(1).map((q, i) => (q[1] - p[i]![1]) / dx[i]!);
  const t = p.map((_, i) => {
    if (i === 0) return m[0]!;
    if (i === n - 1) return m[n - 2]!;
    const a = m[i - 1]!;
    const b = m[i]!;
    return a * b <= 0 ? 0 : (3 * (dx[i - 1]! + dx[i]!)) / ((2 * dx[i]! + dx[i - 1]!) / a + (dx[i]! + 2 * dx[i - 1]!) / b);
  });
  let d = `M${p[0]![0].toFixed(1)},${p[0]![1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = p[i]!;
    const [x1, y1] = p[i + 1]!;
    const h = dx[i]! / 3;
    d += `C${(x0 + h).toFixed(1)},${(y0 + t[i]! * h).toFixed(1)} ${(x1 - h).toFixed(1)},${(y1 - t[i + 1]! * h).toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return d;
}

function Chart({
  title,
  hours,
  lines = [],
  bars,
  unit,
  zero = false,
  fixedMax,
  band,
  legend,
}: {
  title: string;
  hours: WeatherHour[];
  lines?: Series[];
  bars?: { values: (number | null)[]; color: string };
  unit: string;
  /** The scale starts at 0 (amounts, speeds). */
  zero?: boolean;
  fixedMax?: number;
  /** The hours of the tour, highlighted. */
  band: [number, number] | null;
  legend: ReactNode;
}) {
  const id = useId();
  const all = [...lines.flatMap((s) => s.values), ...(bars?.values ?? [])].filter(
    (v): v is number => v !== null && Number.isFinite(v),
  );
  if (!all.length) return null;
  let lo = zero ? 0 : Math.floor(Math.min(...all) - 1);
  let hi = fixedMax ?? Math.ceil(Math.max(...all) + (zero ? 0 : 1));
  if (hi - lo < 1) hi = lo + 1;
  if (zero && hi < 1) hi = 1;
  lo = Math.min(lo, hi - 1);

  const n = hours.length;
  const step = (W - L - R) / Math.max(1, n - 1);
  const x = (i: number) => L + i * step;
  const y = (v: number) => B - ((v - lo) / (hi - lo)) * (B - T);
  const ticks = [lo, (lo + hi) / 2, hi];
  const first = hourOf(hours[0]!);
  const bandX =
    band === null
      ? null
      : [x(Math.max(0, band[0] - first)) - step / 2, x(Math.min(n - 1, band[1] - first)) + step / 2];

  return (
    <figure className="flex flex-col gap-1 rounded-lg border border-border bg-surface p-3">
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{title}</span>
        <span className="flex flex-wrap items-center gap-3 text-xs text-text-muted">{legend}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={id} className="h-auto w-full">
        <title id={id}>{title}</title>
        {bandX ? (
          <rect
            x={bandX[0]}
            y={T - 4}
            width={Math.max(0, bandX[1] - bandX[0])}
            height={B - T + 4}
            rx="4"
            className="fill-text"
            opacity="0.05"
          />
        ) : null}
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth="1" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" className="fill-text-muted" fontSize="13">
              {hi - lo < 4 && !Number.isInteger(v) ? v.toFixed(1) : Math.round(v)}
              {unit}
            </text>
          </g>
        ))}
        {lo < 0 && hi > 0 ? (
          <line
            x1={L}
            x2={W - R}
            y1={y(0)}
            y2={y(0)}
            stroke="#1D5FB4"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.6"
          />
        ) : null}
        {bars
          ? bars.values.map((v, i) =>
              v === null || v <= 0 ? null : (
                <rect
                  key={hours[i]!.time}
                  x={x(i) - step * 0.32}
                  width={step * 0.64}
                  y={y(v)}
                  height={B - y(v)}
                  rx="2"
                  fill={bars.color}
                />
              ),
            )
          : null}
        {lines.map((s) =>
          paths(s.values, x, y).map((pts) => (
            <g key={`${s.color}-${pts[0]}`}>
              {s.area && pts.length > 1 ? (
                <path
                  d={`${smooth(pts)}L${pts.at(-1)!.split(',')[0]},${B}L${pts[0]!.split(',')[0]},${B}Z`}
                  fill={s.color}
                  opacity="0.12"
                />
              ) : null}
              <path
                d={smooth(pts)}
                fill="none"
                stroke={s.color}
                strokeWidth={s.dashed ? 1.5 : 2.5}
                strokeDasharray={s.dashed ? '4 4' : undefined}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </g>
          )),
        )}
        {hours.map((h, i) =>
          i % 4 === 0 ? (
            <text
              key={h.time}
              x={x(i)}
              y={H - 8}
              textAnchor="middle"
              className="fill-text-muted"
              fontSize="13"
            >
              {formatHourMinute(h.time)}
            </text>
          ) : null,
        )}
      </svg>
    </figure>
  );
}

function Key({ color, label, dashed, bar }: { color: string; label: string; dashed?: boolean; bar?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className={bar ? 'h-2.5 w-2.5 rounded-sm' : 'h-0.5 w-4 rounded-full'}
        style={
          dashed
            ? { backgroundImage: `linear-gradient(90deg, ${color} 50%, transparent 50%)`, backgroundSize: '6px 2px' }
            : { backgroundColor: color }
        }
      />
      {label}
    </span>
  );
}

const TEMP = '#E4572E';
const FEELS = '#8A5CF6';
const RAIN = '#2F80ED';
const CHANCE = '#0F9D8A';
const WIND = '#5B6B7F';
const GUST = '#F2A541';

/** Temperature, precipitation and wind through the day, with the tour's hours highlighted. */
export function TourWeatherCharts({
  hours,
  band,
  copy,
}: {
  hours: WeatherHour[];
  band: [number, number] | null;
  copy: ChartCopy;
}) {
  if (hours.length < 2) return null;
  const tourKey = (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="h-2.5 w-4 rounded-sm bg-text opacity-10" />
      {copy.tourHours}
    </span>
  );
  // Probability is drawn on the precipitation scale as a share of its own 0–100 %, so it gets
  // its own chart line scaled to the bars' maximum.
  const rain = hours.map((h) => h.precipitation_mm);
  const rainMax = Math.max(1, ...rain.filter((v): v is number => v !== null));
  const chance = hours.map((h) =>
    h.precipitation_probability_pct === null ? null : (h.precipitation_probability_pct / 100) * rainMax,
  );
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <Chart
        title={`${copy.temperature} (°C)`}
        hours={hours}
        unit="°"
        band={band}
        lines={[
          { values: hours.map((h) => h.temperature_c), color: TEMP, area: true },
          { values: hours.map((h) => h.apparent_temperature_c), color: FEELS, dashed: true },
        ]}
        legend={
          <>
            <Key color={TEMP} label={copy.temperature} />
            <Key color={FEELS} label={copy.feels} dashed />
            {tourKey}
          </>
        }
      />
      <Chart
        title={`${copy.precipitation} (mm)`}
        hours={hours}
        unit=""
        zero
        fixedMax={rainMax}
        band={band}
        bars={{ values: rain, color: RAIN }}
        lines={[{ values: chance, color: CHANCE }]}
        legend={
          <>
            <Key color={RAIN} label="mm" bar />
            <Key color={CHANCE} label={copy.chance} />
            {tourKey}
          </>
        }
      />
      <Chart
        title={`${copy.wind} (km/h)`}
        hours={hours}
        unit=""
        zero
        band={band}
        lines={[
          { values: hours.map((h) => h.wind_speed_kmh), color: WIND, area: true },
          { values: hours.map((h) => h.wind_gusts_kmh), color: GUST },
        ]}
        legend={
          <>
            <Key color={WIND} label={copy.wind} />
            <Key color={GUST} label={copy.gusts} />
            {tourKey}
          </>
        }
      />
    </div>
  );
}
