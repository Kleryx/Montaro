'use client';

import { Button, Callout, Skeleton } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';

import { AdminSection } from '../admin-shell/AdminSection';
import { ADMIN_TD, ADMIN_TH, ADMIN_TR, AdminPageHeader, AdminTable } from '../admin-shell/ui';

import { fetchStorageStats, storageStatsKey } from './client';
import { type DayGrowth, formatBytes, type StorageStats } from './schemas';

function GrowthChart({ growth }: { growth: DayGrowth[] }) {
  const t = useTranslations('admin-photo-storage');
  const format = useFormatter();
  const max = Math.max(1, ...growth.map((day) => day.photos));
  const barWidth = 14;
  const gap = 4;
  const height = 100;
  const width = growth.length * (barWidth + gap) + gap;
  return (
    <figure className="overflow-x-auto">
      <svg role="img" aria-label={t('growth.label')} width={width} height={height + 4} className="text-brand">
        {growth.map((day, index) => {
          const barHeight = day.photos === 0 ? 1 : Math.max(2, Math.round((day.photos / max) * height));
          return (
            <g key={day.date}>
              <title>
                {t('growth.bar', {
                  date: format.dateTime(new Date(day.date), { dateStyle: 'medium' }),
                  photos: day.photos,
                  size: formatBytes(day.bytes),
                })}
              </title>
              <rect
                x={gap + index * (barWidth + gap)}
                y={height - barHeight}
                width={barWidth}
                height={barHeight}
                fill="currentColor"
              />
            </g>
          );
        })}
      </svg>
      <figcaption className="text-sm text-text-muted">{t('growth.caption')}</figcaption>
    </figure>
  );
}

function Report({ stats }: { stats: StorageStats }) {
  const t = useTranslations('admin-photo-storage');
  const format = useFormatter();
  return (
    <>
      <p className="text-lg">
        {t('total', { photos: stats.photos_total, size: formatBytes(stats.bytes_total) })}
      </p>
      {stats.photos_without_size > 0 ? (
        <Callout variant="warning" title={t('unsized', { count: stats.photos_without_size })} />
      ) : null}
      <AdminTable>
          <caption className="sr-only">{t('sources.caption')}</caption>
          <thead>
            <tr>
              <th scope="col" className={ADMIN_TH}>{t('sources.source')}</th>
              <th scope="col" className={`${ADMIN_TH} text-right`}>{t('sources.photos')}</th>
              <th scope="col" className={`${ADMIN_TH} text-right`}>{t('sources.size')}</th>
              <th scope="col" className={`${ADMIN_TH} text-right`}>{t('sources.added')}</th>
            </tr>
          </thead>
          <tbody>
            {stats.sources.map((row) => (
              <tr key={row.source} className={ADMIN_TR}>
                <th scope="row" className={`${ADMIN_TD} font-medium`}>{t(`sources.names.${row.source}`)}</th>
                <td className={`${ADMIN_TD} text-right`}>{format.number(row.photos)}</td>
                <td className={`${ADMIN_TD} text-right`}>{formatBytes(row.bytes)}</td>
                <td className={`${ADMIN_TD} text-right`}>
                  {t('sources.addedValue', {
                    photos: format.number(row.added_30d_photos),
                    size: formatBytes(row.added_30d_bytes),
                  })}
                </td>
              </tr>
            ))}
          </tbody>
        </AdminTable>
      <GrowthChart growth={stats.growth} />
      <section aria-labelledby="bucket-heading">
        <h2 id="bucket-heading" className="text-lg font-semibold">{t('bucket.title')}</h2>
        {stats.bucket ? (
          <ul className="mt-2 list-disc ps-5 text-sm">
            <li>
              {t('bucket.lastRun', {
                date: format.dateTime(new Date(stats.bucket.run_at), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
              })}
            </li>
            <li>
              {t('bucket.held', {
                objects: format.number(stats.bucket.objects),
                size: formatBytes(stats.bucket.bytes),
              })}
            </li>
            <li>
              {t('bucket.deleted', {
                rejected: stats.bucket.rejected_deleted,
                orphans: stats.bucket.orphan_photos_deleted + stats.bucket.orphan_uploads_deleted,
              })}
            </li>
          </ul>
        ) : (
          <p className="mt-2 text-sm text-text-muted">{t('bucket.never')}</p>
        )}
      </section>
    </>
  );
}

/** `/admin/photo-storage`: space taken by photos in the media bucket (admin only). */
export function PhotoStoragePage() {
  const t = useTranslations('admin-photo-storage');
  const stats = useQuery({
    queryKey: storageStatsKey,
    queryFn: ({ signal }) => fetchStorageStats(signal),
  });
  return (
    <AdminSection path="photo-storage">
      <AdminPageHeader title={t('title')} description={t('intro')} />
      <div className="mt-4 flex flex-col gap-6" aria-live="polite">
        {stats.isPending ? <Skeleton className="h-32" label={t('loading')} /> : null}
        {stats.isError ? (
          <Callout variant="critical" title={t('loadFailed')}>
            <Button variant="secondary" onClick={() => void stats.refetch()}>
              {t('retry')}
            </Button>
          </Callout>
        ) : null}
        {stats.isSuccess ? <Report stats={stats.data} /> : null}
      </div>
    </AdminSection>
  );
}
