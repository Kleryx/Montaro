'use client';

import { Callout, StatTile } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';

import { ElevationProfile } from '@/features/elevation-profile';
import { lineStats, romaniaCoverage } from '@/features/gpx-check/stats';
import { usePlannerStore } from '@/features/planner/store';
import { cumulativeDistances, elevationOf } from '@/features/planner-stats/distance';
import { formatLength, splitDuration } from '@/features/trail-page/format';

import type { GpxTrack, ParseResult } from './api';

const WARNING_KEYS = {
  line_too_short: 'lineTooShort',
  elevation_incomplete: 'elevationIncomplete',
  track_simplified: 'trackSimplified',
} as const;

export interface GpxVerificationProps {
  track: GpxTrack;
  kind: 'track' | 'route';
  n: number;
  mode: 'exact' | 'snap';
  warnings: ParseResult['warnings'];
}

/**
 * The check of an imported GPX, next to the map: what was measured on the file. It does not say
 * the route is safe. What the file cannot tell is shown as "unknown".
 */
export function GpxVerification({ track, kind, n, mode, warnings }: GpxVerificationProps) {
  const t = useTranslations('planner-gpx');
  const format = useFormatter();
  const headingId = useId();
  const [cursor, setCursor] = useState<number | null>(null);
  const route = usePlannerStore((state) => state.route);
  const status = usePlannerStore((state) => state.status);

  const coordinates = track.geometry.coordinates;
  const stats = useMemo(() => lineStats(track, kind, n), [track, kind, n]);
  const distances = useMemo(() => cumulativeDistances(coordinates), [coordinates]);
  const elevations = useMemo(() => coordinates.map(elevationOf), [coordinates]);
  const parts = useMemo(
    () => (coordinates.length > 1 ? [{ start_index: 0, end_index: coordinates.length - 1 }] : []),
    [coordinates],
  );
  const coverage = useMemo(
    () => romaniaCoverage(coordinates.map(([lon, lat]) => [lon ?? 0, lat ?? 0])),
    [coordinates],
  );

  const unknown = t('check.unknown');
  const metres = (value: number | null) => (value === null ? null : format.number(value));
  const length = formatLength(stats.lengthM, (v, o) => format.number(v, o));
  const [lengthValue, lengthUnit] = length.split(' ') as [string, string];

  // Trails and duration come from the routing service, so only for a plan aligned to trails.
  const routed = mode === 'snap' && status === 'ready' && route !== null ? route : null;
  const duration =
    routed?.stats.duration_s == null ? null : splitDuration(routed.stats.duration_s);
  const onTrailsM = routed
    ? Math.min(
        routed.stats.length_m,
        routed.trails_used.reduce((sum, trail) => sum + trail.length_m, 0),
      )
    : null;
  const onTrailsPercent =
    routed && onTrailsM !== null && routed.stats.length_m > 0
      ? Math.round((onTrailsM / routed.stats.length_m) * 100)
      : null;

  return (
    <section aria-labelledby={headingId} className="space-y-3 rounded-lg border border-border p-3">
      <h3 id={headingId} className="font-semibold">
        {t('check.title')}
      </h3>
      <p className="text-sm text-text-muted">{t('check.disclaimer')}</p>

      <div className="grid grid-cols-2 gap-2">
        <StatTile
          label={t('check.length')}
          value={lengthValue}
          unit={lengthUnit}
          unknownLabel={unknown}
        />
        <StatTile
          label={t('check.ascent')}
          value={metres(stats.ascentM)}
          unit="m"
          unknownLabel={unknown}
        />
        <StatTile
          label={t('check.descent')}
          value={metres(stats.descentM)}
          unit="m"
          unknownLabel={unknown}
        />
        <StatTile
          label={t('check.duration')}
          value={
            duration === null
              ? null
              : duration.hours > 0
                ? `${duration.hours} h ${duration.minutes} min`
                : `${duration.minutes} min`
          }
          unknownLabel={unknown}
        />
      </div>
      {duration === null ? <p className="text-sm text-text-muted">{t('check.durationHint')}</p> : null}

      <div className="space-y-1">
        <h4 className="font-medium">{t('check.onTrails')}</h4>
        {onTrailsPercent === null ? (
          <p className="text-sm text-text-muted">
            {unknown}. {t('check.onTrailsHint')}
          </p>
        ) : (
          <p className="text-sm">
            {t('check.onTrailsValue', {
              percent: format.number(onTrailsPercent),
              length: formatLength(onTrailsM ?? 0, (v, o) => format.number(v, o)),
            })}
          </p>
        )}
        <p className="text-sm text-text-muted">{t('check.exits')}</p>
      </div>

      {coverage !== 'inside' ? (
        <Callout variant="warning" title={t(`check.coverage.${coverage}`)} />
      ) : null}
      {warnings.map((warning, index) => {
        const key = WARNING_KEYS[warning.code as keyof typeof WARNING_KEYS];
        if (!key || key === 'trackSimplified') return null;
        return (
          <Callout
            key={`${warning.code}-${index}`}
            variant="info"
            title={t(`check.warnings.${key}`)}
          />
        );
      })}

      <div className="space-y-1">
        <h4 className="font-medium">{t('check.profile')}</h4>
        {stats.minEleM === null ? (
          <p className="text-sm text-text-muted">{t('check.noElevation')}</p>
        ) : (
          <ElevationProfile
            distances={distances}
            elevations={elevations}
            parts={parts}
            steepest={[]}
            cursor={cursor}
            onCursorChange={setCursor}
          />
        )}
      </div>
    </section>
  );
}
