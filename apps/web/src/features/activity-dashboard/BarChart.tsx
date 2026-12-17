'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

export interface Bar {
  key: string;
  label: string;
  /** `null` when there were activities, but none has this value: shown as unknown, never as 0. */
  value: number | null;
  text: string;
}

export interface Axis {
  /** How much of the value makes one unit of the axis: 1000 for metres shown in kilometres. */
  size: number;
  unit: string;
}

/** The top of the axis: a round number, whose half is round as well. */
export function axisTop(max: number, whole: boolean): number {
  if (whole && max <= 2) return 2;
  if (max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 4, 6, 8, 10].find((n) => n * power >= max) ?? 10;
  return step * power;
}

/**
 * Columns of one measure over time. The value of a column shows under the pointer or the finger;
 * the same numbers are in a table, for screen readers and the keyboard.
 */
export function BarChart({ title, bars, axis }: { title: string; bars: Bar[]; axis: Axis }) {
  const t = useTranslations('activity-dashboard');
  const format = useFormatter();
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(0, ...bars.map((bar) => bar.value ?? 0));
  const top = axisTop(max / axis.size, axis.unit === '') * axis.size;
  const tick = (value: number) =>
    `${format.number(value / axis.size, { maximumFractionDigits: 1 })} ${axis.unit}`.trim();
  // Few enough names to fit: up to a year of months, or about six weeks; half of them on a phone.
  const every = bars.length <= 12 ? 1 : Math.ceil(bars.length / 6);
  const shown = active === null ? undefined : bars[active];
  const center = active === null ? 0 : ((active + 0.5) / bars.length) * 100;

  return (
    <figure
      aria-labelledby={id}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <figcaption id={id} className="font-semibold">
        {title}
      </figcaption>
      <div aria-hidden="true" className="flex gap-2 text-xs text-text-muted tabular-nums">
        <div className="flex h-40 shrink-0 flex-col justify-between text-right leading-none">
          {/* Without a value there is no scale to name. */}
          <span>{max > 0 ? tick(top) : null}</span>
          <span>{max > 0 ? tick(top / 2) : null}</span>
          <span>0</span>
        </div>
        <div className="min-w-0 flex-1">
          <div
            className="relative h-40"
            onPointerLeave={() => setActive(null)}
            data-testid="chart-plot"
          >
            <span className="absolute inset-x-0 top-0 border-t border-border" />
            <span className="absolute inset-x-0 top-1/2 border-t border-border" />
            <span className="absolute inset-x-0 bottom-0 border-t border-border-strong" />
            <div className="absolute inset-0 flex">
              {bars.map((bar, i) => (
                <div
                  key={bar.key}
                  // The whole column answers the pointer, not only the painted part.
                  className="flex h-full min-w-0 flex-1 items-end justify-center px-px"
                  onPointerEnter={() => setActive(i)}
                  onPointerDown={() => setActive(i)}
                >
                  <span
                    className="w-4/5 max-w-6 rounded-t bg-[var(--mt-mark-green)] transition-opacity duration-150 motion-reduce:transition-none"
                    style={{
                      height: `${((bar.value ?? 0) / top) * 100}%`,
                      // A small value is still visible next to a large one.
                      minHeight: bar.value ? 2 : 0,
                      opacity: active === null || active === i ? 1 : 0.45,
                    }}
                  />
                </div>
              ))}
            </div>
            {max === 0 ? (
              <span className="absolute inset-x-0 top-1/4 -translate-y-1/2 text-center text-sm">
                {t('chart.none')}
              </span>
            ) : null}
            {shown ? (
              <span
                className="pointer-events-none absolute bottom-full z-10 mb-1 rounded-md border border-border bg-surface px-2 py-1 text-sm whitespace-nowrap text-text shadow-raised"
                // The share of its own width it moves back keeps it inside the chart at both ends.
                style={{ left: `${center}%`, transform: `translateX(-${center}%)` }}
              >
                <strong>{shown.text}</strong> · {shown.label}
              </span>
            ) : null}
          </div>
          <div className="mt-1 flex">
            {bars.map((bar, i) => (
              <span key={bar.key} className="relative h-4 min-w-0 flex-1">
                {i % every === 0 ? (
                  <span
                    className={`absolute top-0 whitespace-nowrap ${
                      every > 1 ? 'left-0' : 'left-1/2 -translate-x-1/2'
                    } ${(i / every) % 2 === 1 && bars.length > 6 ? 'hidden sm:block' : ''}`}
                  >
                    {bar.label}
                  </span>
                ) : null}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details>
        <summary className="cursor-pointer text-sm text-text-muted">{t('chart.table')}</summary>
        <table className="mt-2 w-full text-sm">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr>
              <th scope="col" className="text-left">
                {t('chart.period')}
              </th>
              <th scope="col" className="text-right">
                {title}
              </th>
            </tr>
          </thead>
          <tbody>
            {bars.map((bar) => (
              <tr key={bar.key}>
                <th scope="row" className="text-left font-normal">
                  {bar.label}
                </th>
                <td className="text-right tabular-nums">{bar.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
