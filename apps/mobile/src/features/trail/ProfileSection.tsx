import { useQuery } from '@tanstack/react-query';
import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useFormatter, useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { fetchProfile, type TrailDetail, type TrailProfile } from './api';
import { formatLength, profileColumns } from './format';
import { Notice, Section } from './ui';

const MAX_COLUMNS = 60;
const CHART_HEIGHT = 120;
const MIN_BAR = 3;

/** A simple elevation profile: one column per stretch, a gap where the elevation is unknown. */
function Chart({ profile, trail }: { profile: TrailProfile; trail: TrailDetail }): ReactNode {
  const t = useTranslations('mobile-trail');
  const format = useFormatter();
  const { palette } = usePreferences();
  const known = profile.elevations_m.filter((value): value is number => value !== null);
  if (known.length === 0) return <Notice glyph="ⓘ">{t('profile.noData')}</Notice>;
  const min = Math.min(...known);
  const max = Math.max(...known);
  const span = Math.max(max - min, 1);
  const columns = profileColumns(profile.elevations_m, MAX_COLUMNS);
  const meters = (value: number): string =>
    t('stats.meters', { value: format.number(Math.round(value)) });
  const last = profile.distances_m[profile.distances_m.length - 1];
  const length = last ?? trail.length_m;
  const lengthText =
    length === null || length === undefined
      ? t('unknown')
      : formatLength(length, t, (value, options) => format.number(value, options));
  const hasGaps = columns.some((value) => value === null);
  return (
    <View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={t('profile.label', {
          min: meters(min),
          max: meters(max),
          length: lengthText,
        })}
        style={[styles.chart, { borderColor: palette.border }]}
      >
        {columns.map((value, index) => (
          <View key={index} style={styles.slot}>
            {value === null ? null : (
              <View
                style={[
                  styles.bar,
                  {
                    backgroundColor: palette.brand,
                    height: MIN_BAR + ((value - min) / span) * (CHART_HEIGHT - MIN_BAR),
                  },
                ]}
              />
            )}
          </View>
        ))}
      </View>
      <View style={styles.axis}>
        <Text style={[styles.axisText, { color: palette['text-muted'] }]}>{meters(min)}</Text>
        <Text style={[styles.axisText, { color: palette['text-muted'] }]}>{meters(max)}</Text>
      </View>
      <Text style={[styles.axisText, { color: palette['text-muted'] }]}>
        {t('profile.summary', { min: meters(min), max: meters(max) })}
        {hasGaps ? ` ${t('profile.unknownParts')}` : ''}
      </Text>
    </View>
  );
}

/**
 * The elevation profile: from the phone when the trail is saved offline, otherwise from the API
 * (online only).
 */
export function ProfileSection({
  trail,
  saved,
  offline,
}: {
  trail: TrailDetail;
  /** Profile stored with the offline trail, if any. */
  saved: TrailProfile | null;
  offline: boolean;
}): ReactNode {
  const t = useTranslations('mobile-trail');
  const query = useQuery({
    queryKey: ['trail', trail.slug, 'profile'],
    queryFn: ({ signal }) => fetchProfile(trail.slug, signal),
    enabled: saved === null && !offline,
  });
  const profile = saved ?? query.data ?? null;
  let body: ReactNode;
  if (profile) body = <Chart profile={profile} trail={trail} />;
  else if (offline) body = <Notice glyph="ⓘ">{t('profile.onlineOnly')}</Notice>;
  else if (query.isError) body = <Notice alert>{t('profile.failed')}</Notice>;
  else body = <Text accessibilityRole="progressbar">{t('profile.loading')}</Text>;
  return <Section title={t('profile.title')}>{body}</Section>;
}

const styles = StyleSheet.create({
  chart: {
    height: CHART_HEIGHT,
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderBottomWidth: 1,
  },
  slot: { flex: 1, height: CHART_HEIGHT, justifyContent: 'flex-end', paddingHorizontal: 0.5 },
  bar: { width: '100%' },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  axisText: { fontSize: 13, lineHeight: 18 },
});
