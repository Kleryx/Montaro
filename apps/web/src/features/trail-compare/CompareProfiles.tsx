'use client';

import { UnknownValue } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import {
  continuousRuns,
  elevationExtent,
  invertScale,
  linearScale,
  linePath,
  nearestIndex,
} from '@/features/elevation-profile/geometry';
import { formatLength } from '@/features/trail-page/format';

import { type CompareColumn, columnName } from './columns';
import { Marker, SeriesSwatch, seriesAt } from './palette';

const WIDTH = 640;
const HEIGHT = 260;
const MARGIN = { top: 14, right: 14, bottom: 30, left: 56 };

/** The elevation profiles of the trails on one distance axis, each with its own line style. */
export function CompareProfiles({ columns }: { columns: CompareColumn[] }) {
  const t = useTranslations('trail-compare');
  const format = useFormatter();
  const number = (value: number, options?: Intl.NumberFormatOptions) =>
    format.number(value, options);

  const [cursor, setCursor] = useState<number | null>(null);
  const drawn = columns.map((column, index) => ({
    column,
    series: seriesAt(index),
    profile: column.profile,
  }));
  const withData = drawn.filter(
    (item) => item.profile && elevationExtent(item.profile.elevations_m) !== null,
  );
  const maxDistance = Math.max(0, ...withData.map((item) => item.profile?.distances_m.at(-1) ?? 0));
  const extents = withData.map((item) => elevationExtent(item.profile?.elevations_m ?? []));
  const lows = extents.flatMap((extent) => (extent ? [extent[0]] : []));
  const highs = extents.flatMap((extent) => (extent ? [extent[1]] : []));
  const minEle = lows.length > 0 ? Math.min(...lows) : 0;
  const maxEle = highs.length > 0 ? Math.max(...highs) : 0;
  const x = linearScale([0, maxDistance], [MARGIN.left, WIDTH - MARGIN.right]);
  const y = linearScale([minEle, maxEle], [HEIGHT - MARGIN.bottom, MARGIN.top]);
  const toDistance = invertScale([0, maxDistance], [MARGIN.left, WIDTH - MARGIN.right]);
  const clamp = (value: number) => Math.min(maxDistance, Math.max(0, value));
  const elevation = (value: number) => t('meters', { value: number(Math.round(value)) });

  // What the cursor is over: each trail's elevation at that distance, `null` past its end.
  const hover = withData.flatMap(({ column, series, profile }) => {
    if (cursor === null || !profile) return [];
    const end = profile.distances_m.at(-1) ?? 0;
    const index = nearestIndex(profile.distances_m, cursor);
    const distance = profile.distances_m[index];
    if (cursor > end || index < 0 || distance === undefined) return [];
    return [{ column, series, distance, elevation: profile.elevations_m[index] ?? null }];
  });

  return (
    <section aria-labelledby="compare-profiles-title" className="flex flex-col gap-3">
      <h2 id="compare-profiles-title" className="text-xl font-semibold">
        {t('profiles.title')}
      </h2>
      {withData.length > 0 ? (
        <div
          role="group"
          tabIndex={0}
          aria-label={t('profiles.chartLabel')}
          aria-describedby="compare-profiles-hint"
          className="relative w-full max-w-3xl rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            if (box.width === 0) return;
            setCursor(clamp(toDistance(((event.clientX - box.left) / box.width) * WIDTH)));
          }}
          onPointerLeave={() => setCursor(null)}
          onBlur={() => setCursor(null)}
          onKeyDown={(event) => {
            const step = Math.max(maxDistance / 50, 1);
            const current = cursor ?? 0;
            if (event.key === 'ArrowRight') setCursor(clamp(current + step));
            else if (event.key === 'ArrowLeft') setCursor(clamp(current - step));
            else if (event.key === 'Home') setCursor(0);
            else if (event.key === 'End') setCursor(maxDistance);
            else if (event.key === 'Escape') setCursor(null);
            else return;
            event.preventDefault();
          }}
        >
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full" aria-hidden="true">
          <line
            x1={MARGIN.left}
            x2={MARGIN.left}
            y1={MARGIN.top}
            y2={HEIGHT - MARGIN.bottom}
            stroke="currentColor"
            strokeOpacity={0.4}
          />
          <line
            x1={MARGIN.left}
            x2={WIDTH - MARGIN.right}
            y1={HEIGHT - MARGIN.bottom}
            y2={HEIGHT - MARGIN.bottom}
            stroke="currentColor"
            strokeOpacity={0.4}
          />
          <text
            x={MARGIN.left - 6}
            y={y(maxEle) + 4}
            textAnchor="end"
            fontSize="12"
            fill="currentColor"
          >
            {elevation(maxEle)}
          </text>
          <text
            x={MARGIN.left - 6}
            y={y(minEle)}
            textAnchor="end"
            fontSize="12"
            fill="currentColor"
          >
            {elevation(minEle)}
          </text>
          <text x={MARGIN.left} y={HEIGHT - 8} fontSize="12" fill="currentColor">
            {formatLength(0, number)}
          </text>
          <text
            x={WIDTH - MARGIN.right}
            y={HEIGHT - 8}
            textAnchor="end"
            fontSize="12"
            fill="currentColor"
          >
            {formatLength(maxDistance, number)}
          </text>
          {withData.map(({ column, series, profile }) => {
            if (!profile) return null;
            const runs = continuousRuns(profile.elevations_m, profile.parts);
            return (
              <path
                key={column.slug}
                data-testid={`profile-line-${column.slug}`}
                d={linePath(
                  runs,
                  (i) => x(profile.distances_m[i] ?? 0),
                  (i) => y(profile.elevations_m[i] ?? minEle),
                )}
                fill="none"
                stroke={series.color}
                strokeWidth={2.5}
                strokeDasharray={series.dash}
                strokeLinecap="round"
              />
            );
          })}
          {cursor !== null ? (
            <>
              <line
                x1={x(cursor)}
                x2={x(cursor)}
                y1={MARGIN.top}
                y2={HEIGHT - MARGIN.bottom}
                stroke="currentColor"
                strokeOpacity={0.6}
                strokeDasharray="3 3"
              />
              {hover.map((item) =>
                item.elevation === null ? null : (
                  <Marker
                    key={item.column.slug}
                    series={item.series}
                    x={x(item.distance)}
                    y={y(item.elevation)}
                    size={5}
                  />
                ),
              )}
            </>
          ) : null}
        </svg>
        {cursor !== null ? (
          <div
            aria-live="polite"
            className="pointer-events-none absolute top-1 z-10 w-max max-w-[14rem] rounded-md border border-border bg-surface p-2 text-sm shadow-card"
            style={
              x(cursor) / WIDTH > 0.6
                ? { right: `${(1 - x(cursor) / WIDTH) * 100 + 2}%` }
                : { left: `${(x(cursor) / WIDTH) * 100 + 2}%` }
            }
          >
            <p className="font-medium">{formatLength(cursor, number)}</p>
            <ul className="flex flex-col gap-0.5">
              {hover.map((item) => (
                <li key={item.column.slug} className="flex items-center gap-2">
                  <SeriesSwatch series={item.series} />
                  <span>
                    {columnName(item.column)}:{' '}
                    {item.elevation === null ? (
                      <UnknownValue label={t('unknown')} />
                    ) : (
                      elevation(item.elevation)
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        </div>
      ) : null}
      <p id="compare-profiles-hint" className="text-sm text-text-muted">
        {t('profiles.hint')}
      </p>
      <ul aria-label={t('profiles.legend')} className="flex flex-col gap-1 text-sm">
        {drawn.map(({ column, series, profile }) => (
          <li key={column.slug} className="flex items-center gap-3">
            <SeriesSwatch series={series} />
            <span>
              {columnName(column)} · {t(`profiles.stroke.${series.key}`)}
              {column.profileStatus === 'loading' && column.state.kind === 'ok'
                ? ` · ${t('loading')}`
                : ''}
              {column.profileStatus === 'error' ||
              (profile && elevationExtent(profile.elevations_m) === null)
                ? ` · ${t('profiles.unavailable')}`
                : ''}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
