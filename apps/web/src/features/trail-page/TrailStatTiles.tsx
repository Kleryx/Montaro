'use client';

import { ClockIcon, RulerIcon, TrendDownIcon, TrendUpIcon } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type ReactNode, useId, useState } from 'react';

import { fetchProfile, profileKey } from '@/features/trail-profile/api';

import { useTrailPage } from './context';

/** Effort 1–4, from easy to very demanding: green, yellow, orange, red. */
const EFFORT_COLORS = ['#5BC46A', '#E5C23A', '#F08A3C', '#EF5A3C'] as const;
/** SAC T1–T6: the Swiss hiking scale colours, from easy paths to alpine terrain. */
const SAC_COLORS = ['#E9C13C', '#E2A23A', '#D9792F', '#6E9BE0', '#4F7CCB', '#3B5EA8'] as const;
/** The spruce of the brand, on the light panel. */

/** The figures share one colour, the green of the profile's valleys. */
const TONE = '#2E9E5B';

/** The profile is tinted by height, like a relief map: green valleys, warm summits. */
const HEIGHT_STOPS = [
  { offset: '0%', color: '#E0703A' },
  { offset: '45%', color: '#D9AE2F' },
  { offset: '100%', color: '#2E9E5B' },
] as const;

const tint = (color: string, amount: number) =>
  `color-mix(in srgb, ${color} ${amount}%, transparent)`;

/** "15,5 km" → a large "15,5" and a small "km"; every number large, every word small. */
function Figure({ text }: { text: string }) {
  // A range („15 h – 22 h 30”): each end stays whole, and may wrap after the dash.
  const ends = text.split(' – ');
  if (ends.length === 2) {
    return (
      <span className="flex flex-wrap items-baseline gap-x-1">
        <span className="whitespace-nowrap">
          <FigureParts text={ends[0] ?? ''} small /> <span className="text-sm text-text-muted">–</span>
        </span>
        <span className="whitespace-nowrap">
          <FigureParts text={ends[1] ?? ''} small />
        </span>
      </span>
    );
  }
  return <FigureParts text={text} />;
}

function FigureParts({ text, small = false }: { text: string; small?: boolean }) {
  const parts = text.split(/(\d[\d.,]*)/).filter(Boolean);
  return (
    <span className="tabular-nums">
      {parts.map((part, i) =>
        /^\d/.test(part) ? (
          <span
            key={i}
            className={`${small ? 'text-[1.5rem] sm:text-[1.625rem]' : 'text-[1.75rem] sm:text-[2rem]'} leading-none font-bold tracking-tight`}
          >
            {part}
          </span>
        ) : (
          <span key={i} className="text-sm font-medium text-text-muted">
            {part}
          </span>
        ),
      )}
    </span>
  );
}

function Metric({
  icon,
  tone,
  label,
  value,
  info,
}: {
  icon: ReactNode;
  tone: string;
  label: string;
  value: string;
  info?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 px-4 py-3">
      <dt className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
        <span
          className="inline-flex size-7 items-center justify-center rounded-full"
          style={{ color: tone, backgroundColor: tint(tone, 16) }}
        >
          {icon}
        </span>
        {label}
        {info}
      </dt>
      <dd className="m-0">
        <Figure text={value} />
      </dd>
    </div>
  );
}

/** The trail's shape as a filled silhouette, from the elevation profile shared with the chart. */
function Silhouette({ min, max }: { min: number | null; max: number | null }) {
  const { trail, direction } = useTrailPage();
  const gradientId = useId();
  const profile = useQuery({
    queryKey: profileKey(trail.slug, direction),
    queryFn: ({ signal }) => fetchProfile(trail.slug, direction, signal),
    retry: false,
  });
  const points = (profile.data?.distances_m ?? [])
    .map((d, i) => [d, profile.data?.elevations_m[i] ?? null] as const)
    .filter((p): p is readonly [number, number] => p[1] !== null);
  // Without a profile the lowest and highest points are still written out.
  if (points.length < 2) {
    if (min === null && max === null) return null;
    return (
      <div
        aria-hidden="true"
        className="flex gap-4 border-t border-border px-4 py-3 text-sm tabular-nums"
      >
        {min !== null ? <span>▼ {min}</span> : null}
        {max !== null ? <span>▲ {max}</span> : null}
      </div>
    );
  }

  const total = points.at(-1)![0] || 1;
  const low = Math.min(...points.map((p) => p[1]));
  const high = Math.max(...points.map((p) => p[1]));
  const span = Math.max(high - low, 1);
  const W = 600;
  const H = 90;
  const x = (d: number) => ((d / total) * W).toFixed(1);
  const y = (e: number) => (8 + (1 - (e - low) / span) * (H - 16)).toFixed(1);
  // A trail with gaps in its data is drawn in pieces, never joined across a gap.
  const data = profile.data!;
  const parts = data.parts.length
    ? data.parts
    : [{ start_index: 0, end_index: data.distances_m.length - 1 }];
  const pieces = parts
    .map((part) => {
      const piece: [number, number][] = [];
      for (let i = part.start_index; i <= part.end_index; i++) {
        const e = data.elevations_m[i];
        if (e !== null && e !== undefined) piece.push([data.distances_m[i]!, e]);
      }
      return piece;
    })
    .filter((piece) => piece.length > 1)
    .map((piece) => {
      const line = piece.map(([d, e], i) => `${i ? 'L' : 'M'}${x(d)} ${y(e)}`).join(' ');
      return { line, area: `${line} L${x(piece.at(-1)![0])} ${H} L${x(piece[0]![0])} ${H} Z` };
    });

  return (
    <div aria-hidden="true" className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="mt-profile-reveal block h-20 w-full sm:h-24"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2={H} gradientUnits="userSpaceOnUse">
            {HEIGHT_STOPS.map((stop) => (
              <stop key={stop.offset} offset={stop.offset} stopColor={stop.color} stopOpacity="0.4" />
            ))}
          </linearGradient>
          <linearGradient id={`${gradientId}l`} x1="0" y1="0" x2="0" y2={H} gradientUnits="userSpaceOnUse">
            {HEIGHT_STOPS.map((stop) => (
              <stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
            ))}
          </linearGradient>
        </defs>
        {pieces.map((piece, i) => (
          <path key={`a${i}`} d={piece.area} fill={`url(#${gradientId})`} />
        ))}
        {pieces.map((piece, i) => (
          <path
            key={`l${i}`}
            d={piece.line}
            fill="none"
            stroke={`url(#${gradientId}l)`}
            strokeWidth="2.5"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {max !== null ? (
        <span
          className="mt-profile-tag absolute top-1 right-4 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums text-white"
          style={{ backgroundColor: HEIGHT_STOPS[0].color, animationDelay: '0.9s' }}
        >
          ▲ {max}
        </span>
      ) : null}
      {min !== null ? (
        <span
          className="mt-profile-tag absolute bottom-1 left-4 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums text-white"
          style={{ backgroundColor: HEIGHT_STOPS[2].color, animationDelay: '0.15s' }}
        >
          ▼ {min}
        </span>
      ) : null}
    </div>
  );
}

export interface StatValues {
  length: string | null;
  duration: string | null;
  ascent: string | null;
  descent: string | null;
  effort: number | null;
  minEle: string | null;
  maxEle: string | null;
  minEleM: number | null;
  maxEleM: number | null;
  sac: { scale: number; text: string } | null;
}

/**
 * The trail's numbers on one light panel, in the spruce of the signpost above it: large figures
 * with small units, effort as four bars that fill and warm up with the level, the SAC grade on its
 * six steps and the trail's own shape at the bottom, with its lowest and highest points. Colour is
 * never the only carrier: every value is also written out.
 */
export function TrailStatTiles({ values }: { values: StatValues }) {
  const t = useTranslations('trail-page');
  const tLevels = useTranslations('explore-filters');
  const { effort, sac } = values;
  const [durationInfoOpen, setDurationInfoOpen] = useState(false);
  const durationInfoId = useId();
  const metrics = [
    { key: 'length', icon: <RulerIcon size={16} />, value: values.length },
    { key: 'duration', icon: <ClockIcon size={16} />, value: values.duration },
    { key: 'ascent', icon: <TrendUpIcon size={16} />, value: values.ascent },
    { key: 'descent', icon: <TrendDownIcon size={16} />, value: values.descent },
  ].filter((m): m is typeof m & { value: string } => m.value !== null);
  const effortName =
    effort === null
      ? null
      : tLevels(`effort.${effort}`).charAt(0).toLocaleUpperCase() +
        tLevels(`effort.${effort}`).slice(1);

  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface text-text shadow-card">
      <dl className="m-0 grid grid-cols-2 divide-border sm:grid-cols-4 sm:divide-x [&>*:nth-child(n+3)]:border-t [&>*:nth-child(n+3)]:border-border sm:[&>*:nth-child(n+3)]:border-t-0">
        {metrics.map((m) => (
          <Metric
            key={m.key}
            icon={m.icon}
            tone={TONE}
            label={t(`stats.${m.key}`)}
            value={m.value}
            info={
              m.key === 'duration' ? (
                <button
                  type="button"
                  aria-expanded={durationInfoOpen}
                  aria-controls={durationInfoId}
                  aria-label={t('stats.durationInfo.toggle')}
                  onClick={() => setDurationInfoOpen((open) => !open)}
                  className="ml-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-border-strong text-[11px] leading-none font-bold text-text-muted hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  i
                </button>
              ) : null
            }
          />
        ))}
      </dl>
      {durationInfoOpen ? (
        <div
          id={durationInfoId}
          className="flex flex-col gap-1.5 border-t border-border px-4 py-3 text-sm text-text"
        >
          <p className="m-0">{t('stats.durationInfo.formula')}</p>
          <p className="m-0">{t('stats.durationInfo.combine')}</p>
          <p className="m-0">{t('stats.durationInfo.range')}</p>
          <p className="m-0">{t('stats.durationInfo.real')}</p>
        </div>
      ) : null}
      {effort !== null || sac ? (
        <dl className="m-0 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border px-4 py-3">
          {effort !== null ? (
            <div className="flex items-center gap-3">
              <dt className="text-xs font-medium text-text-muted">{t('stats.effort')}</dt>
              <dd className="m-0 flex items-center gap-2.5">
                <span aria-hidden="true" className="flex items-end gap-1">
                  {[1, 2, 3, 4].map((step) => (
                    <span
                      key={step}
                      className="w-2 rounded-sm"
                      style={{
                        height: `${8 + step * 4}px`,
                        backgroundColor:
                          step <= effort ? EFFORT_COLORS[effort - 1] : 'var(--mt-border)',
                      }}
                    />
                  ))}
                </span>
                <span className="font-semibold">{effortName}</span>
                <span className="text-xs text-text-muted">
                  {t('stats.effortValue', { value: effort })}
                </span>
              </dd>
            </div>
          ) : null}
          {sac ? (
            <div className="flex items-center gap-3">
              <dt className="text-xs font-medium text-text-muted">{t('stats.sac')}</dt>
              <dd className="m-0 flex items-center gap-2">
                <span aria-hidden="true" className="flex gap-0.5">
                  {SAC_COLORS.map((color, i) => (
                    <span
                      key={color}
                      className="flex h-5 w-6 items-center justify-center rounded text-[10px] font-bold"
                      style={{
                        backgroundColor: i + 1 === sac.scale ? color : 'var(--mt-surface-muted)',
                        color: i + 1 === sac.scale ? '#0F172A' : 'var(--mt-text-muted)',
                      }}
                    >
                      T{i + 1}
                    </span>
                  ))}
                </span>
                <span className="font-semibold">{sac.text}</span>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      <div className="sr-only">
        {values.minEle && values.maxEle
          ? `${t('stats.altitude')}: ${t('stats.altitudeValue', { min: values.minEle, max: values.maxEle })}`
          : null}
      </div>
      <Silhouette min={values.minEleM} max={values.maxEleM} />
    </div>
  );
}
