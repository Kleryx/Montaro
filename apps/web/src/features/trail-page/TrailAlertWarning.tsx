'use client';

import { Callout } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';

import { fetchTrailAlerts, isActive, sortBySeverity, trailAlertsKey } from '@/features/alerts/api';
import { Link } from '@/i18n/navigation';

/** Where the full alert cards are on the trail page (`AlertsBanner`). */
export const TRAIL_ALERTS_ANCHOR = 'trail-alerts';

/**
 * A short warning shown first when the trail has an active official alert (#1027): the most severe
 * one (what and since when), how many there are, and a link to the details. With no active alert
 * it shows nothing and says nothing about the trail being safe. Loading and its failure are told
 * by `AlertsBanner` on the trail page; `showFailure` tells it here, where that banner is not.
 */
export function TrailAlertWarning({
  slug,
  href,
  showFailure = false,
}: {
  slug: string;
  /** Where the details are: the anchor on the trail page, or the trail page itself. */
  href: string;
  showFailure?: boolean;
}) {
  const t = useTranslations('alerts');
  const english = useLocale() === 'en';
  const format = useFormatter();
  // Same query as `AlertsBanner`, so the trail page asks for the alerts once.
  const query = useQuery({
    queryKey: trailAlertsKey(slug),
    queryFn: ({ signal }) => fetchTrailAlerts(slug, signal),
    retry: false,
    enabled: slug.length > 0,
  });
  const alerts = useMemo(
    () => sortBySeverity((query.data ?? []).filter((alert) => isActive(alert))),
    [query.data],
  );

  if (query.isError && showFailure) {
    return (
      <p role="alert" className="text-sm text-text">
        {t('banner.failed')}
      </p>
    );
  }
  const first = alerts[0];
  if (!first) return null;

  const parsed = new Date(first.valid_from);
  const since = Number.isNaN(parsed.getTime())
    ? t('card.unknown')
    : format.dateTime(parsed, { dateStyle: 'medium' });
  const title = (english ? first.title.en : null) || first.title.ro;
  const kind = `${t(`severity.${first.severity}`)} · ${t(`types.${first.type}`)}`;
  const linkClass = 'text-sm font-semibold underline underline-offset-4';
  return (
    <Callout
      variant={first.severity}
      title={alerts.length > 1 ? `${t('page.count', { count: alerts.length })}: ${kind}` : kind}
    >
      <p className="font-medium">{title}</p>
      <p className="text-sm">{t('card.validFrom', { date: since })}</p>
      {href.startsWith('#') ? (
        <a href={href} className={linkClass}>
          {t('banner.heading')}
        </a>
      ) : (
        <Link href={href} className={linkClass}>
          {t('banner.heading')}
        </Link>
      )}
    </Callout>
  );
}
