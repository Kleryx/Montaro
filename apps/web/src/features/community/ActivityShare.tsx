'use client';

import { UnknownValue } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';

import type { PostShare } from './schemas';
import { Icon, type IconName } from './ui';

const VIEW = 200;
const PAD = 12;

/** The generalized route (about 1 km precision) as a line, with no map and no start marker. */
function RouteLine({ points, label }: { points: number[][]; label: string }) {
  const valid = points.filter((p) => p.length >= 2 && p.every(Number.isFinite)) as [number, number][];
  if (valid.length < 2) return null;
  const lats = valid.map((p) => p[1]);
  const lons = valid.map((p) => p[0]);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const minX = Math.min(...lons) * kx;
  const width = Math.max(Math.max(...lons) * kx - minX, 1e-6);
  const minY = Math.min(...lats);
  const height = Math.max(Math.max(...lats) - minY, 1e-6);
  const scale = (VIEW - 2 * PAD) / Math.max(width, height);
  const offsetX = (VIEW - width * scale) / 2;
  const offsetY = (VIEW - height * scale) / 2;
  const d = valid
    .map(
      ([lon, lat], i) =>
        `${i === 0 ? 'M' : 'L'}${(offsetX + (lon * kx - minX) * scale).toFixed(1)} ${(VIEW - offsetY - (lat - minY) * scale).toFixed(1)}`,
    )
    .join(' ');
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      className="h-40 w-full rounded-xl bg-surface text-brand"
    >
      <path d={d} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Only what the author chose to share; a value the API does not give is "unknown". */
export function ActivityShare({ share }: { share: PostShare }) {
  const t = useTranslations('community');
  const format = useFormatter();
  if (!share.show_map && !share.show_stats && !share.day) return null;
  const stats = share.show_stats ? share.stats : null;
  const km = (m: number) =>
    `${format.number(m / 1000, { maximumFractionDigits: 1 })} km`;
  const duration = (s: number) => {
    const minutes = Math.round(s / 60);
    const h = Math.floor(minutes / 60);
    return h > 0 ? `${h} h ${minutes % 60} min` : `${minutes} min`;
  };
  const cells: { key: string; icon: IconName; value: string | null }[] = stats
    ? [
        { key: 'distance', icon: 'ruler', value: stats.distance_m === null ? null : km(stats.distance_m) },
        {
          key: 'ascent',
          icon: 'ascent',
          value: stats.ascent_m === null ? null : `${format.number(Math.round(stats.ascent_m))} m`,
        },
        {
          key: 'time',
          icon: 'clock',
          value: stats.moving_time_s === null ? null : duration(stats.moving_time_s),
        },
      ]
    : [];
  return (
    <div className="community-inset flex flex-col gap-3 p-3">
      {share.day ? (
        <p className="inline-flex items-center gap-1.5 px-1 text-sm font-medium text-text-muted">
          <Icon name="calendar" className="size-4" />
          <time dateTime={share.day}>
            {format.dateTime(new Date(share.day), { dateStyle: 'long', timeZone: 'UTC' })}
          </time>
        </p>
      ) : null}
      {cells.length > 0 ? (
        <dl className="grid grid-cols-3 gap-2 text-center">
          {cells.map((cell) => (
            <div key={cell.key} className="rounded-xl bg-surface px-2 py-3">
              <dt className="flex flex-col items-center gap-1 text-xs text-text-muted">
                <Icon name={cell.icon} className="size-[18px]" />
                {t(`activity.${cell.key}`)}
              </dt>
              <dd className="text-lg font-bold tabular-nums">
                {cell.value ?? <UnknownValue label={t('unknown')} />}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {share.show_map ? (
        share.route ? (
          <RouteLine points={share.route} label={t('activity.routeLabel')} />
        ) : (
          <p className="text-sm text-text-muted">
            {share.route_visible_at
              ? t('activity.routeLater', {
                  date: format.dateTime(new Date(share.route_visible_at), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                })
              : t('activity.routeUnknown')}
          </p>
        )
      ) : null}
    </div>
  );
}
