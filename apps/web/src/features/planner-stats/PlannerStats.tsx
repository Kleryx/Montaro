'use client';

import { markingLabel, type Marking, type MarkingLocale } from '@montaro/geo';
import { MarkingBadge, StatTile } from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';

import { ElevationProfile } from '@/features/elevation-profile';
import { usePlannerStore } from '@/features/planner/store';
import { formatLength, pointAtDistance, splitDuration } from '@/features/trail-page/format';
import { Link } from '@/i18n/navigation';

import { usePlannerCursor } from './cursor';
import { PersonalPace } from './PersonalPace';
import { cumulativeDistances, elevationOf } from './distance';

type Translate = ReturnType<typeof useTranslations<'planner-stats'>>;

const SURFACES = ['paved', 'unpaved', 'path', 'unknown'];
const SAC = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'unknown'];

/** Horizontal bars: every segment has its label and percentage as text, not only a colour. */
function Bars({
  title,
  items,
  label,
}: {
  title: string;
  items: { key: string; length_m: number }[];
  label: (key: string) => string;
}) {
  const t = useTranslations('planner-stats');
  const format = useFormatter();
  const total = items.reduce((sum, item) => sum + item.length_m, 0);
  if (total <= 0) {
    return (
      <div className="space-y-1">
        <h3 className="font-medium">{title}</h3>
        <p className="text-text-muted">{t('unknown')}</p>
      </div>
    );
  }
  const length = (m: number) => formatLength(m, (v, o) => format.number(v, o));
  return (
    <div className="space-y-1">
      <h3 className="font-medium">{title}</h3>
      <ul className="space-y-2">
        {items
          .filter((item) => item.length_m > 0)
          .map((item) => {
            const percent = (item.length_m / total) * 100;
            return (
              <li key={item.key} className="space-y-1">
                <span className="text-sm">
                  {label(item.key)}: {length(item.length_m)} ({format.number(Math.round(percent))}%)
                </span>
                <div aria-hidden="true" className="h-2 rounded bg-surface-muted">
                  <div className="h-2 rounded bg-brand" style={{ width: `${percent}%` }} />
                </div>
              </li>
            );
          })}
      </ul>
    </div>
  );
}

function labelOf(t: Translate, group: 'surface' | 'sac', key: string): string {
  const full = `${group}.${key}` as Parameters<Translate>[0];
  return t.has(full) ? t(full) : key;
}

/** Statistics, surfaces, difficulty, trails used and elevation profile of the planned route. */
export function PlannerStats() {
  const t = useTranslations('planner-stats');
  const locale = useLocale() as MarkingLocale;
  const format = useFormatter();
  const route = usePlannerStore((state) => state.route);
  const profile = usePlannerStore((state) => state.profile);
  const setCursorPosition = usePlannerCursor((state) => state.set);
  const [cursor, setCursor] = useState<number | null>(null);

  const coordinates = useMemo(() => route?.geometry.coordinates ?? [], [route]);
  const distances = useMemo(() => cumulativeDistances(coordinates), [coordinates]);
  const elevations = useMemo(() => coordinates.map(elevationOf), [coordinates]);
  const parts = useMemo(
    () => (coordinates.length > 1 ? [{ start_index: 0, end_index: coordinates.length - 1 }] : []),
    [coordinates],
  );

  // A new route or no route: the cursor is gone.
  useEffect(() => {
    setCursor(null);
    setCursorPosition(null);
  }, [route, setCursorPosition]);

  if (!route || coordinates.length < 2) {
    return (
      <section aria-labelledby="planner-stats-title" className="space-y-2">
        <h2 id="planner-stats-title" className="text-lg font-semibold">
          {t('title')}
        </h2>
        <p className="text-text-muted">{t('empty')}</p>
      </section>
    );
  }

  const onCursorChange = (distance: number | null) => {
    setCursor(distance);
    setCursorPosition(distance === null ? null : pointAtDistance([coordinates], distance));
  };

  const { stats } = route;
  const number = (value: number | null) =>
    value === null ? null : format.number(Math.round(value));
  const length = formatLength(stats.length_m, (v, o) => format.number(v, o));
  const [lengthValue, lengthUnit] = length.split(' ') as [string, string];
  const duration = stats.duration_s === null ? null : splitDuration(stats.duration_s);
  const unknown = t('unknown');

  return (
    <section aria-labelledby="planner-stats-title" className="space-y-4">
      <h2 id="planner-stats-title" className="text-lg font-semibold">
        {t('title')}
      </h2>
      <div className="grid grid-cols-2 gap-2">
        <StatTile
          label={t('length')}
          value={lengthValue}
          unit={lengthUnit}
          unknownLabel={unknown}
        />
        <StatTile
          label={t('ascent')}
          value={number(stats.ascent_m)}
          unit="m"
          unknownLabel={unknown}
        />
        <StatTile
          label={t('descent')}
          value={number(stats.descent_m)}
          unit="m"
          unknownLabel={unknown}
        />
        <StatTile
          label={t('duration')}
          value={
            duration === null
              ? null
              : duration.hours > 0
                ? `${duration.hours} h ${duration.minutes} min`
                : `${duration.minutes} min`
          }
          unknownLabel={unknown}
        />
        <StatTile
          label={t('minElevation')}
          value={number(stats.min_ele_m)}
          unit="m"
          unknownLabel={unknown}
        />
        <StatTile
          label={t('maxElevation')}
          value={number(stats.max_ele_m)}
          unit="m"
          unknownLabel={unknown}
        />
      </div>
      <PersonalPace durationS={stats.duration_s} activityType={profile} />

      <Bars
        title={t('surfaces')}
        items={SURFACES.map((key) => ({
          key,
          length_m: route.surfaces.find((s) => s.type === key)?.length_m ?? 0,
        })).concat(
          route.surfaces
            .filter((s) => !SURFACES.includes(s.type))
            .map((s) => ({ key: s.type, length_m: s.length_m })),
        )}
        label={(key) => labelOf(t, 'surface', key)}
      />
      <Bars
        title={t('sacTitle')}
        items={SAC.map((key) => ({
          key,
          length_m: route.sac_scale.find((s) => s.value === key)?.length_m ?? 0,
        }))}
        label={(key) => labelOf(t, 'sac', key)}
      />

      <div className="space-y-1">
        <h3 className="font-medium">{t('trailsUsed')}</h3>
        {route.trails_used.length === 0 ? (
          <p className="text-text-muted">{t('noTrails')}</p>
        ) : (
          <ul className="space-y-1">
            {route.trails_used.map((trail) => {
              const marking = trail.marking as Marking;
              return (
                <li key={trail.slug} className="flex min-h-11 flex-wrap items-center gap-2">
                  <MarkingBadge
                    size="sm"
                    marking={marking}
                    label={markingLabel(marking, locale)}
                    className="min-w-0"
                  />
                  <Link
                    href={`/trails/${encodeURIComponent(trail.slug)}`}
                    className="inline-flex min-h-11 items-center underline"
                  >
                    {trail.name ?? t('unnamedTrail')}
                  </Link>
                  <span className="text-sm text-text-muted">
                    {t('usedLength', {
                      length: formatLength(trail.length_m, (v, o) => format.number(v, o)),
                    })}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-1">
        <h3 className="font-medium">{t('profile')}</h3>
        <ElevationProfile
          distances={distances}
          elevations={elevations}
          parts={parts}
          steepest={[]}
          cursor={cursor}
          onCursorChange={onCursorChange}
        />
      </div>
    </section>
  );
}
