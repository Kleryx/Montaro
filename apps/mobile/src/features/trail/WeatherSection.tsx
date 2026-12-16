import { useQuery } from '@tanstack/react-query';
import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useFormatter, useTranslations } from 'use-intl';

import { ApiError } from '@/lib/api';
import { usePreferences } from '@/providers/preferences';

import { fetchWeather, type WeatherPoint } from './api';
import { isHttps, parseDate, todayInRomania } from './format';
import { ActionButton, ExternalLink, Notice, Section } from './ui';

function errorKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'provider_not_configured') return 'weather.errorNotConfigured';
    if (error.code === 'provider_unavailable' || error.status === 502 || error.status === 504) {
      return 'weather.errorUnavailable';
    }
  }
  return 'weather.errorGeneric';
}

function PointCard({ point }: { point: WeatherPoint }): ReactNode {
  const t = useTranslations('mobile-trail');
  const format = useFormatter();
  const { palette } = usePreferences();
  const unknown = t('unknown');
  const n = (value: number): string => format.number(Math.round(value));
  const { daily } = point;
  const temperature =
    daily.temperature_min_c === null || daily.temperature_max_c === null
      ? unknown
      : t('weather.temperatureValue', {
          min: n(daily.temperature_min_c),
          max: n(daily.temperature_max_c),
        });
  const rows: [string, string][] = [
    [t('weather.temperature'), temperature],
    [
      t('weather.precipitation'),
      daily.precipitation_sum_mm === null
        ? unknown
        : t('weather.precipitationValue', {
            value: format.number(daily.precipitation_sum_mm, { maximumFractionDigits: 1 }),
          }),
    ],
    [
      t('weather.gusts'),
      daily.wind_gusts_max_kmh === null
        ? unknown
        : t('weather.gustsValue', { value: n(daily.wind_gusts_max_kmh) }),
    ],
    [
      t('weather.freezingLevel'),
      point.freezing_level_m === null
        ? unknown
        : t('weather.metersValue', { value: n(point.freezing_level_m) }),
    ],
  ];
  const title = t(
    point.kind === 'start'
      ? 'weather.pointStart'
      : point.kind === 'end'
        ? 'weather.pointEnd'
        : 'weather.pointHighest',
  );
  const elevation =
    point.ele_m === null ? '' : ` · ${t('weather.metersValue', { value: n(point.ele_m) })}`;
  return (
    <View
      accessible
      accessibilityLabel={`${title}${elevation}. ${rows.map(([k, v]) => `${k}: ${v}`).join('. ')}`}
      style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      <Text style={[styles.pointTitle, { color: palette.text }]}>
        {title}
        {elevation}
      </Text>
      {rows.map(([label, value]) => (
        <Text key={label} style={[styles.row, { color: palette.text }]}>
          <Text style={{ color: palette['text-muted'] }}>{label}: </Text>
          {value}
        </Text>
      ))}
    </View>
  );
}

/** Today's forecast at the trail's points; online only, with the source and the times. */
export function WeatherSection({
  slug,
  offline,
}: {
  slug: string;
  offline: boolean;
}): ReactNode {
  const t = useTranslations('mobile-trail');
  const format = useFormatter();
  const { palette } = usePreferences();
  const date = todayInRomania();
  const query = useQuery({
    queryKey: ['trail-weather', slug, date],
    queryFn: ({ signal }) => fetchWeather(slug, date, signal),
    enabled: !offline,
    retry: false,
  });
  const time = (iso: string | null): string => {
    const parsed = parseDate(iso);
    return parsed ? format.dateTime(parsed, { dateStyle: 'medium', timeStyle: 'short' }) : t('unknown');
  };
  let body: ReactNode;
  if (offline) body = <Notice glyph="ⓘ">{t('weather.offline')}</Notice>;
  else if (query.isPending) body = <Text accessibilityRole="progressbar">{t('weather.loading')}</Text>;
  else if (query.isError) {
    body = (
      <>
        <Notice alert>{t(errorKey(query.error))}</Notice>
        <ActionButton label={t('weather.retry')} onPress={() => void query.refetch()} />
      </>
    );
  } else {
    const weather = query.data;
    body = (
      <>
        {weather.stale ? <Notice alert>{t('weather.stale')}</Notice> : null}
        {weather.points.length === 0 ? <Notice glyph="ⓘ">{t('weather.noPoints')}</Notice> : null}
        {weather.points.map((point) => (
          <PointCard key={point.kind} point={point} />
        ))}
        <Text style={[styles.meta, { color: palette['text-muted'] }]}>
          {t('weather.source', {
            provider: weather.provider.name,
            generated: time(weather.generated_at),
            fetched: time(weather.fetched_at),
          })}
        </Text>
        {isHttps(weather.provider.url) ? (
          <ExternalLink label={t('weather.openSource')} url={weather.provider.url} />
        ) : null}
        <Text style={[styles.meta, { color: palette['text-muted'] }]}>
          {t('weather.uncertainty')}
        </Text>
      </>
    );
  }
  return <Section title={t('weather.title')}>{body}</Section>;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 2 },
  pointTitle: { fontSize: 16, fontWeight: '700' },
  row: { fontSize: 15, lineHeight: 21 },
  meta: { fontSize: 13, lineHeight: 18 },
});
