'use client';

import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';

import type { TrailDetail } from '@/features/trail-page/api';
import { ApiError } from '@/lib/api';

import { fetchWarnings, type Warning, warningsKey } from './api';

const LEVEL_STYLE = {
  yellow: 'border-yellow-600 bg-yellow-100',
  orange: 'border-orange-600 bg-orange-100',
  red: 'border-red-700 bg-red-100',
} as const;

/** Only https links are shown as links. */
function safeUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function WarningCard({ warning }: { warning: Warning }) {
  const t = useTranslations('trail-warnings');
  const format = useFormatter();
  const date = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' });
  const href = safeUrl(warning.url);
  return (
    <article
      className={`flex flex-col gap-2 rounded-lg border-2 p-3 text-neutral-900 ${LEVEL_STYLE[warning.level]}`}
    >
      <p className="text-base font-semibold">{t('code', { level: warning.level })}</p>
      <p className="font-medium">{warning.event}</p>
      <p className="text-sm">
        {warning.onset && warning.expires
          ? t('period', { from: date(warning.onset), until: date(warning.expires) })
          : warning.expires
            ? t('until', { until: date(warning.expires) })
            : t('periodUnknown')}
      </p>
      {warning.area_desc ? <p className="text-sm">{warning.area_desc}</p> : null}
      {warning.description ? <p className="text-sm">{warning.description}</p> : null}
      <p className="text-sm">
        {t('source')}{' '}
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('sourceLink', { name: warning.source })}
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            {warning.source}
          </a>
        ) : (
          warning.source
        )}
      </p>
    </article>
  );
}

/** Slot of the trail page: active official warnings for the counties of the trail. */
export function WarningsSection({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-warnings');
  const locale = useLocale();
  const query = useQuery({
    queryKey: warningsKey(trail.slug, locale),
    queryFn: ({ signal }) => fetchWarnings(trail.slug, locale, signal),
    retry: (count, error) => !(error instanceof ApiError && error.status === 503) && count < 2,
  });

  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 503) {
      return <p className="text-sm text-text-muted">{t('unavailable')}</p>;
    }
    return (
      <section aria-labelledby="trail-warnings-title" className="flex flex-col gap-2">
        <h2 id="trail-warnings-title" className="text-xl font-semibold">
          {t('title')}
        </h2>
        <p role="alert">{t('loadFailed')}</p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="min-h-11 min-w-11 self-start rounded-md border border-border px-4 font-medium"
        >
          {t('retry')}
        </button>
      </section>
    );
  }
  const items = query.data?.items ?? [];
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="trail-warnings-title" className="flex flex-col gap-3">
      <h2 id="trail-warnings-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      {items.map((warning, index) => (
        <WarningCard key={`${warning.level}|${warning.event}|${warning.onset}|${index}`} warning={warning} />
      ))}
      <p className="text-sm text-text-muted">{t('notice')}</p>
    </section>
  );
}
