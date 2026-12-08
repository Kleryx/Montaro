'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';

export interface Bar {
  key: string;
  label: string;
  value: number;
  text: string;
}

const HEIGHT = 160;
const LABEL = 20;

/** Bars in SVG, with the same numbers in a table for screen readers and keyboard users. */
export function BarChart({ title, bars, color }: { title: string; bars: Bar[]; color: string }) {
  const t = useTranslations('activity-dashboard');
  const id = useId();
  const max = Math.max(0, ...bars.map((bar) => bar.value));
  const width = Math.max(bars.length * 14, 280);
  const step = width / Math.max(bars.length, 1);
  const every = Math.ceil(bars.length / 12);

  return (
    <figure aria-labelledby={id} className="flex flex-col gap-2">
      <figcaption id={id} className="font-semibold">
        {title}
      </figcaption>
      <svg
        viewBox={`0 0 ${width} ${HEIGHT + LABEL}`}
        className="h-48 w-full"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <line x1={0} x2={width} y1={HEIGHT} y2={HEIGHT} stroke="currentColor" opacity={0.3} />
        {bars.map((bar, i) => {
          const h = max > 0 ? (bar.value / max) * (HEIGHT - 8) : 0;
          return (
            <g key={bar.key}>
              <rect
                x={i * step + step * 0.15}
                y={HEIGHT - h}
                width={step * 0.7}
                height={h}
                fill={color}
                rx={1}
              >
                <title>{`${bar.label}: ${bar.text}`}</title>
              </rect>
              {i % every === 0 && (
                <text
                  x={i * step + step / 2}
                  y={HEIGHT + 14}
                  textAnchor="middle"
                  fontSize={10}
                  fill="currentColor"
                >
                  {bar.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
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
                <td className="text-right">{bar.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
