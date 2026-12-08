'use client';

import { Callout } from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';

import type { Alert } from './api';

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * One official alert: severity (icon and word), type, title, text, source (link), publication
 * date and validity. English falls back to Romanian, and says so.
 */
export function AlertCard({ alert }: { alert: Alert }) {
  const t = useTranslations('alerts');
  const format = useFormatter();
  const english = useLocale() === 'en';

  const date = (iso: string | null): string => {
    const parsed = iso ? new Date(iso) : null;
    return parsed && !Number.isNaN(parsed.getTime())
      ? format.dateTime(parsed, { dateStyle: 'medium', timeStyle: 'short' })
      : t('card.unknown');
  };

  const title = (english ? alert.title.en : null) || alert.title.ro;
  const body = (english ? alert.body.en : null) || alert.body.ro;
  const titleInRomanian = english && !alert.title.en;
  const bodyInRomanian = english && !alert.body.en;
  const romanianOnly = titleInRomanian || bodyInRomanian;

  const sourceName = alert.source.name.trim();
  const sourceUrl = alert.source.url.trim();

  return (
    <article data-testid="alert-card" data-severity={alert.severity}>
      <Callout
        variant={alert.severity}
        title={`${t(`severity.${alert.severity}`)} · ${t(`types.${alert.type}`)}`}
      >
        <h3 className="font-semibold" lang={titleInRomanian ? 'ro' : undefined}>
          {title}
        </h3>
        <p className="whitespace-pre-line" lang={bodyInRomanian ? 'ro' : undefined}>
          {body}
        </p>
        {romanianOnly ? (
          <p className="text-sm italic text-text-muted">{t('card.onlyRomanian')}</p>
        ) : null}
        <p className="mt-2 text-sm text-text-muted">
          {t('card.validFrom', { date: date(alert.valid_from) })}{' '}
          {alert.valid_until
            ? t('card.validUntil', { date: date(alert.valid_until) })
            : t('card.validNoEnd')}
        </p>
        <p className="text-sm text-text-muted">
          {sourceName ? (
            <>
              {t('card.source')}{' '}
              {isHttps(sourceUrl) ? (
                <a
                  href={sourceUrl}
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center underline underline-offset-4"
                >
                  {sourceName}
                </a>
              ) : (
                sourceName
              )}
            </>
          ) : (
            t('card.sourceUnknown')
          )}
        </p>
        <p className="text-sm text-text-muted">
          {t('card.published', { date: date(alert.published_at) })}
        </p>
      </Callout>
    </article>
  );
}
