'use client';

import { Badge } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';

import type { TrailDetail } from '@/features/trail-page/api';

import { dayToDate, fetchVerification, safeSource, verificationKey } from './api';

/**
 * Slot of the trail page: what was verified, how and when. It says nothing about the safety of the
 * trail. Nothing is shown for a trail without a verification.
 */
export function VerificationBadge({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-verification');
  const format = useFormatter();
  const query = useQuery({
    queryKey: verificationKey(trail.slug),
    queryFn: ({ signal }) => fetchVerification(trail.slug, signal),
  });

  if (query.isError) return <p className="text-sm text-text-muted">{t('badge.error')}</p>;
  const verification = query.data;
  if (!verification) return null;

  const date = format.dateTime(dayToDate(verification.verified_at), {
    dateStyle: 'long',
    timeZone: 'UTC',
  });
  const source = safeSource(verification.source_url);

  return (
    <section aria-label={t('badge.label')} className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Badge tone="neutral">
          <span aria-hidden="true" className="mr-1">
            ✓
          </span>
          {t(`badge.${verification.method}`, { date })}
        </Badge>
        {source ? (
          <a
            href={source.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('badge.sourceLink', { host: source.host })}
            className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
          >
            {t('badge.source', { host: source.host })}
          </a>
        ) : null}
      </div>
      {verification.stale ? (
        <p className="text-sm font-semibold text-warning-text">
          <span aria-hidden="true" className="mr-1">
            ⚠
          </span>
          {t('badge.stale')}
        </p>
      ) : null}
      <p className="text-sm text-text-muted">{t('badge.explanation')}</p>
    </section>
  );
}
