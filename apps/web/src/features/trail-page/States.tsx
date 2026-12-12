'use client';

import { Button, Callout } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

import type { RetiredDetails } from './api';

export function TrailLoading() {
  const t = useTranslations('trail-page');
  return (
    <p role="status" className="py-8 text-center text-text-muted">
      {t('loading')}
    </p>
  );
}

export function TrailLoadError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('trail-page');
  return (
    <div className="flex flex-col items-start gap-3 py-4">
      <Callout variant="critical" title={t('error.title')} />
      <Button onClick={onRetry}>{t('error.retry')}</Button>
    </div>
  );
}

export function TrailNotFound() {
  const t = useTranslations('trail-page');
  return (
    <section className="flex flex-col items-start gap-3 py-4">
      <h1 className="text-2xl font-semibold">{t('notFound.title')}</h1>
      <p className="text-text-muted">{t('notFound.description')}</p>
      <Link href="/search" className="inline-flex min-h-11 items-center underline">
        {t('notFound.search')}
      </Link>
    </section>
  );
}

/** A retired trail (410): the message and the link to OpenStreetMap, no statistics. */
export function TrailRetired({ details }: { details: RetiredDetails }) {
  const t = useTranslations('trail-page');
  const format = useFormatter();
  const parsed = details.retired_at ? new Date(details.retired_at) : null;
  const date =
    parsed && !Number.isNaN(parsed.getTime())
      ? format.dateTime(parsed, { dateStyle: 'long', timeZone: 'UTC' })
      : null;
  return (
    <section className="flex flex-col items-start gap-3 py-4">
      <h1 className="text-2xl font-semibold">{details.name ?? t('retired.title')}</h1>
      <Callout
        variant="warning"
        title={date ? t('retired.message', { date }) : t('retired.messageNoDate')}
      />
      {details.osm_url ? (
        <a
          href={details.osm_url}
          rel="noopener noreferrer"
          target="_blank"
          className="inline-flex min-h-11 items-center underline"
        >
          {t('source.viewOnOsm')}
        </a>
      ) : null}
      <p className="text-sm text-text-muted">{t('source.osmAttribution')}</p>
      <SafetyNote />
    </section>
  );
}

/** Discreet, neutral safety note: small muted text with a quiet icon, never a colored callout. */
export function SafetyNote() {
  const t = useTranslations('trail-page');
  return (
    <aside className="mt-6 flex items-start gap-2 text-xs text-text-muted">
      <svg
        viewBox="0 0 24 24"
        width="14"
        height="14"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="mt-0.5 shrink-0"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4M12 8h.01" />
      </svg>
      <p>
        <span className="font-medium">{t('safety.title')}.</span> {t('safety.text')}
      </p>
    </aside>
  );
}
