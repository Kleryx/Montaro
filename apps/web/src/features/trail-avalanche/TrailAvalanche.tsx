'use client';

import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';

import { avalancheKey, type Bulletin, fetchAvalanche } from './api';

/** Only https links are shown as links; the API already requires this of every source. */
function safeUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

export function BulletinCard({ bulletin }: { bulletin: Bulletin }) {
  const t = useTranslations('avalanche');
  const format = useFormatter();
  const date = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' });
  const threshold = format.number(bulletin.elevation_threshold_m, { useGrouping: false });
  const href = safeUrl(bulletin.source_url);
  const levels = [
    { key: 'levelBelow', level: bulletin.level_below },
    { key: 'levelAbove', level: bulletin.level_above },
  ] as const;

  return (
    <article className="flex flex-col gap-2 rounded-lg border border-border-strong bg-surface p-3">
      <p className="text-base font-semibold">
        {t('section.risk', {
          below: bulletin.level_below,
          above: bulletin.level_above,
          threshold,
        })}
      </p>
      <ul aria-label={t('section.levelsLabel')} className="list-disc pl-5">
        {levels.map(({ key, level }) => (
          <li key={key}>{t(`section.${key}`, { threshold, level, name: t(`scale.${level}`) })}</li>
        ))}
      </ul>
      <p className="text-sm">
        {t('section.period', {
          from: date(bulletin.valid_from),
          until: date(bulletin.valid_until),
        })}
      </p>
      <p className="text-sm">{t('section.published', { date: date(bulletin.published_at) })}</p>
      <p className="text-sm">
        {t('section.source')}{' '}
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('section.sourceLink', { name: bulletin.source_name })}
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            {bulletin.source_name}
          </a>
        ) : (
          bulletin.source_name
        )}
      </p>
      {bulletin.note ? (
        <p className="text-sm">
          <span className="font-medium">{t('section.note')}</span> {bulletin.note}
        </p>
      ) : null}
    </article>
  );
}

/** The active bulletins of a trail. Nothing is shown while loading or when there are none. */
export function TrailAvalanche({ slug }: { slug: string }) {
  const t = useTranslations('avalanche');
  const locale = useLocale();
  const query = useQuery({
    queryKey: avalancheKey(slug, locale),
    queryFn: ({ signal }) => fetchAvalanche(slug, locale, signal),
  });

  if (query.isError) {
    return (
      <section aria-labelledby="trail-avalanche-title" className="flex flex-col gap-2">
        <h2 id="trail-avalanche-title" className="text-xl font-semibold">
          {t('section.title')}
        </h2>
        <p role="alert">{t('section.loadFailed')}</p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="min-h-11 min-w-11 self-start rounded-md border border-border px-4 font-medium"
        >
          {t('section.retry')}
        </button>
      </section>
    );
  }
  const items = query.data?.items ?? [];
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="trail-avalanche-title" className="flex flex-col gap-3">
      <h2 id="trail-avalanche-title" className="text-xl font-semibold">
        {t('section.title')}
      </h2>
      {items.map((bulletin) => (
        <BulletinCard
          key={`${bulletin.source_url}|${bulletin.valid_from}|${bulletin.published_at}`}
          bulletin={bulletin}
        />
      ))}
      <p className="text-sm text-text-muted">{t('section.notice')}</p>
    </section>
  );
}
