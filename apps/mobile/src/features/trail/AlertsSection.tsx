import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText, type StatusGlyph } from '@/components/ui/StatusIcon';
import { useFormatter, useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { fetchTrailAlerts, type TrailAlert } from './api';
import { isActive, isHttps, parseDate, sortBySeverity } from './format';
import { ActionButton, ExternalLink, Notice, Section } from './ui';

const GLYPH: Record<TrailAlert['severity'], StatusGlyph> = { critical: '⛔', warning: '⚠', info: 'ⓘ' };

/** One official alert: severity (glyph and word), type, text, source, publication date, validity. */
function AlertCard({ alert }: { alert: TrailAlert }): ReactNode {
  const t = useTranslations('mobile-trail');
  const format = useFormatter();
  const { palette, locale } = usePreferences();
  const english = locale === 'en';
  const date = (iso: string | null): string => {
    const parsed = parseDate(iso);
    return parsed ? format.dateTime(parsed, { dateStyle: 'medium', timeStyle: 'short' }) : t('unknown');
  };
  const title = (english ? alert.title.en : null) || alert.title.ro;
  const body = (english ? alert.body.en : null) || alert.body.ro;
  const romanianOnly = english && (!alert.title.en || !alert.body.en);
  const sourceName = alert.source.name.trim();
  const sourceUrl = alert.source.url.trim();
  const heading = `${t(`alerts.severity.${alert.severity}`)} · ${t(`alerts.types.${alert.type}`)}`;
  return (
    <View
      style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
      accessible
      accessibilityLabel={`${heading}. ${title}. ${body}`}
    >
      <IconText glyph={GLYPH[alert.severity]} style={[styles.heading, { color: palette.text }]}>
        {heading}
      </IconText>
      <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
      <Text style={[styles.body, { color: palette.text }]}>{body}</Text>
      {romanianOnly ? (
        <Text style={[styles.meta, { color: palette['text-muted'] }]}>
          {t('alerts.onlyRomanian')}
        </Text>
      ) : null}
      <Text style={[styles.meta, { color: palette['text-muted'] }]}>
        {t('alerts.validFrom', { date: date(alert.valid_from) })}{' '}
        {alert.valid_until
          ? t('alerts.validUntil', { date: date(alert.valid_until) })
          : t('alerts.validNoEnd')}
      </Text>
      <Text style={[styles.meta, { color: palette['text-muted'] }]}>
        {sourceName ? t('alerts.source', { name: sourceName }) : t('alerts.sourceUnknown')}
      </Text>
      {sourceName && isHttps(sourceUrl) ? (
        <ExternalLink label={sourceName} url={sourceUrl} />
      ) : null}
      <Text style={[styles.meta, { color: palette['text-muted'] }]}>
        {t('alerts.published', { date: date(alert.published_at) })}
      </Text>
    </View>
  );
}

/**
 * The official alerts that apply to the trail, most severe first. With none, it says so and that
 * this does not mean the trail is free of hazards; offline or on failure it says that too.
 */
export function AlertsSection({
  slug,
  offline,
}: {
  slug: string;
  /** The phone is showing saved data: alerts are online only. */
  offline: boolean;
}): ReactNode {
  const t = useTranslations('mobile-trail');
  const query = useQuery({
    queryKey: ['alerts', 'trail', slug],
    queryFn: ({ signal }) => fetchTrailAlerts(slug, signal),
    enabled: !offline,
    retry: false,
  });
  const alerts = useMemo(
    () => sortBySeverity((query.data ?? []).filter((alert) => isActive(alert))),
    [query.data],
  );
  let body: ReactNode;
  if (offline) body = <Notice>{t('alerts.offline')}</Notice>;
  else if (query.isPending) body = <Text accessibilityRole="progressbar">{t('alerts.loading')}</Text>;
  else if (query.isError) {
    body = (
      <>
        <Notice alert>{t('alerts.failed')}</Notice>
        <ActionButton label={t('alerts.retry')} onPress={() => void query.refetch()} />
      </>
    );
  } else if (alerts.length === 0) body = <Notice glyph="ⓘ">{t('alerts.none')}</Notice>;
  else body = alerts.map((alert) => <AlertCard key={alert.id} alert={alert} />);
  return <Section title={t('alerts.title')}>{body}</Section>;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  heading: { fontSize: 15, fontWeight: '700' },
  title: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 21 },
  meta: { fontSize: 13, lineHeight: 18 },
});
