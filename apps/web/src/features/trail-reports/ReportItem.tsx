'use client';

import { Badge, Button } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { FlagButton } from '@/features/flag-content/FlagButton';
import { fetchPhotos, photosKey } from '@/features/trail-photos/api';
import { PhotoImage } from '@/features/trail-photos/PhotoImage';
import { useSession } from '@/lib/session';

import type { Freshness, TrailReport } from './api';
import { ConditionLabel } from './ConditionLabel';
import { ThanksButton } from './ThanksButton';

const TONE = { recent: 'brand', older: 'neutral', old: 'warning' } as const;

/** The freshness as text, so the badge never relies on colour. */
export function FreshnessBadge({ freshness }: { freshness: Freshness }) {
  const t = useTranslations('trail-reports');
  return <Badge tone={TONE[freshness]}>{t(`freshness.${freshness}`)}</Badge>;
}

/** Photos of one report, requested only after the reader asks for them. */
function ReportPhotos({ report }: { report: TrailReport }) {
  const t = useTranslations('trail-reports');
  const { user } = useSession();
  const [shown, setShown] = useState(false);
  const query = useQuery({
    queryKey: photosKey('report', report.id),
    queryFn: ({ signal }) => fetchPhotos('report', report.id, null, signal),
    enabled: shown,
  });
  // The API sends the author's own photos in any state; nobody else sees them.
  const photos = (query.data?.items ?? []).filter(
    (photo) => photo.status === 'visible' || (user !== null && photo.author.id === user.id),
  );

  if (report.photos_count === 0) return null;
  if (!shown) {
    return (
      <Button variant="secondary" className="self-start" onClick={() => setShown(true)}>
        {t('photos.show', { count: report.photos_count })}
      </Button>
    );
  }
  if (query.isPending) return <p role="status">{t('photos.loading')}</p>;
  if (query.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2">
        <p>{t('photos.error')}</p>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  }
  if (photos.length === 0) return <p className="text-text-muted">{t('photos.none')}</p>;
  return (
    <ul aria-label={t('photos.label')} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {photos.map((photo) => (
        <li key={photo.id} className="overflow-hidden rounded-md bg-surface-muted">
          <PhotoImage photo={photo} sizes="(min-width: 640px) 200px, 45vw" className="w-full" />
        </li>
      ))}
    </ul>
  );
}

/** One report: freshness, tour date, conditions, text, photos on request, author and flag. */
export function ReportItem({ report }: { report: TrailReport }) {
  const t = useTranslations('trail-reports');
  const format = useFormatter();
  const { user } = useSession();
  const titleId = `trail-report-${report.id}`;
  const text = report.text?.trim();
  const author = report.author.display_name.trim() || t('unknown');
  const hikedOn = new Date(`${report.hiked_on}T00:00:00Z`);

  return (
    <li className="list-none">
      <article
        aria-labelledby={titleId}
        className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3 text-text"
      >
        <header className="flex flex-wrap items-center gap-2">
          <FreshnessBadge freshness={report.freshness} />
          <h3 id={titleId} className="text-base font-semibold">
            {t('hikedOn')}{' '}
            {Number.isNaN(hikedOn.getTime()) ? (
              t('unknown')
            ) : (
              <time dateTime={report.hiked_on}>
                {format.dateTime(hikedOn, { dateStyle: 'long', timeZone: 'UTC' })}
              </time>
            )}
          </h3>
        </header>

        {report.freshness === 'old' ? (
          <p className="text-sm text-text-muted">{t('oldNote')}</p>
        ) : null}

        {report.conditions.length > 0 ? (
          <ul aria-label={t('conditionsLabel')} className="flex flex-wrap gap-2">
            {report.conditions.map((condition) => (
              <li key={condition} className="list-none">
                <ConditionLabel condition={condition} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-text-muted">{t('conditionsUnknown')}</p>
        )}

        {text ? <p className="whitespace-pre-line">{text}</p> : null}

        <ReportPhotos report={report} />

        <ThanksButton reportId={report.id} />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-text-muted">{t('by', { name: author })}</p>
          {user?.id === report.author.id ? null : (
            <FlagButton target={{ type: 'report', id: report.id }} />
          )}
        </div>
      </article>
    </li>
  );
}
