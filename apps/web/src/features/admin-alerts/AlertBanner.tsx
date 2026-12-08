'use client';

import { Callout } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';

import { BANNER_VARIANT } from './display';
import type { AlertType, Severity } from './schemas';

export interface BannerAlert {
  type: AlertType;
  severity: Severity;
  title: { ro: string; en: string | null };
  body: { ro: string; en: string | null };
  source: { name: string; url: string };
  valid_from: string | null;
  valid_until: string | null;
  published_at: string | null;
}

/**
 * The banner a trail page shows for an official alert: severity (icon and word, not only
 * colour), type, title, text, official source and validity. English falls back to Romanian.
 */
export function AlertBanner({ alert, locale }: { alert: BannerAlert; locale: 'ro' | 'en' }) {
  const t = useTranslations('admin-alerts');
  const format = useFormatter();
  const date = (iso: string | null) =>
    iso && !Number.isNaN(new Date(iso).getTime())
      ? format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' })
      : t('preview.dateUnknown');
  const title = (locale === 'en' ? alert.title.en : null) || alert.title.ro;
  const body = (locale === 'en' ? alert.body.en : null) || alert.body.ro;
  const hasSource = alert.source.name.trim() !== '' && alert.source.url.trim() !== '';

  return (
    <Callout
      variant={BANNER_VARIANT[alert.severity]}
      title={`${t(`severity.${alert.severity}`)} · ${t(`types.${alert.type}`)}: ${title || t('preview.emptyTitle')}`}
    >
      <p className="whitespace-pre-line">{body || t('preview.emptyBody')}</p>
      <p className="mt-2 text-sm text-text-muted">
        {t('preview.validFrom', { date: date(alert.valid_from) })}{' '}
        {alert.valid_until
          ? t('preview.validUntil', { date: date(alert.valid_until) })
          : t('preview.validUnknownEnd')}
      </p>
      <p className="mt-1 text-sm text-text-muted">
        {hasSource ? (
          <>
            {t('preview.source')}{' '}
            <a
              href={alert.source.url}
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center underline underline-offset-4"
            >
              {alert.source.name}
            </a>
          </>
        ) : (
          t('preview.sourceMissing')
        )}
      </p>
      <p className="text-sm text-text-muted">
        {t('preview.published', { date: date(alert.published_at) })}
      </p>
    </Callout>
  );
}
