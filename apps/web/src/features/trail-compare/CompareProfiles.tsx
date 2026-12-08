'use client';

import { useFormatter, useTranslations } from 'next-intl';

import {
  continuousRuns,
  elevationExtent,
  linearScale,
  linePath,
} from '@/features/elevation-profile/geometry';
import { formatLength } from '@/features/trail-page/format';

import { type CompareColumn, columnName } from './columns';

const WIDTH = 640;
const HEIGHT = 260;
const MARGIN = { top: 14, right: 14, bottom: 30, left: 56 };
/** One stroke style per trail, so the lines differ by more than colour. */
export const STROKES = [
  { dash: undefined, key: 'solid' },
  { dash: '10 5', key: 'dashed' },
  { dash: '2 4', key: 'dotted' },
] as const;

/** The elevation profiles of the trails on one distance axis, each with its own line style. */
export function CompareProfiles({ columns }: { columns: CompareColumn[] }) {
  const t = useTranslations('trail-compare');
  const format = useFormatter();
  const number = (value: number, options?: Intl.NumberFormatOptions) =>
    format.number(value, options);

  const drawn = columns.map((column, index) => ({
    column,
    stroke: STROKES[index] ?? STROKES[0],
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
  const elevation = (value: number) => t('meters', { value: number(Math.round(value)) });

  return (
    <section aria-labelledby="compare-profiles-title" className="flex flex-col gap-3">
      <h2 id="compare-profiles-title" className="text-xl font-semibold">
        {t('profiles.title')}
      </h2>
      {withData.length > 0 ? (
        <svg
          role="img"
          aria-label={t('profiles.chartLabel')}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full max-w-3xl"
        >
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
          {withData.map(({ column, stroke, profile }) => {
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
                stroke="currentColor"
                strokeWidth={2.5}
                strokeDasharray={stroke.dash}
                strokeLinecap="round"
              />
            );
          })}
        </svg>
      ) : null}
      <ul aria-label={t('profiles.legend')} className="flex flex-col gap-1 text-sm">
        {drawn.map(({ column, stroke, profile }) => (
          <li key={column.slug} className="flex items-center gap-3">
            <svg aria-hidden="true" width="48" height="8" className="shrink-0">
              <line
                x1="0"
                x2="48"
                y1="4"
                y2="4"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeDasharray={stroke.dash}
              />
            </svg>
            <span>
              {columnName(column)} · {t(`profiles.stroke.${stroke.key}`)}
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
