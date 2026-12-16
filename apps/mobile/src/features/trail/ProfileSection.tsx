import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { Text } from '@/components/ui/Text';
import { useFormatter, useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { fetchProfile, type TrailDetail, type TrailProfile } from './api';
import { formatLength } from './format';
import { Notice, Section } from './ui';

const CHART_HEIGHT = 120;
const PAD_TOP = 6;

/**
 * The line of each stretch with a known elevation, x by distance and y by elevation; a stretch
 * without data breaks the line, so nothing is drawn where the elevation is unknown.
 */
function segments(profile: TrailProfile, width: number, min: number, span: number): string[][] {
  const total = profile.distances_m[profile.distances_m.length - 1] || 1;
  const out: string[][] = [];
  let current: string[] = [];
  profile.elevations_m.forEach((value, index) => {
    if (value === null) {
      if (current.length > 0) out.push(current);
      current = [];
      return;
    }
    const x = ((profile.distances_m[index] ?? 0) / total) * width;
    const y = PAD_TOP + (1 - (value - min) / span) * (CHART_HEIGHT - PAD_TOP);
    current.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  });
  if (current.length > 0) out.push(current);
  return out;
}

/** The elevation profile as a filled line, like the web's (#1354), drawn with react-native-svg. */
function Chart({ profile, trail }: { profile: TrailProfile; trail: TrailDetail }): ReactNode {
  const t = useTranslations('mobile-trail');
  const format = useFormatter();
  const { palette } = usePreferences();
  const known = profile.elevations_m.filter((value): value is number => value !== null);
  if (known.length === 0) return <Notice glyph="ⓘ">{t('profile.noData')}</Notice>;
  const min = Math.min(...known);
  const max = Math.max(...known);
  const span = Math.max(max - min, 1);
  const [width, setWidth] = useState(0);
  const meters = (value: number): string =>
    t('stats.meters', { value: format.number(Math.round(value)) });
  const last = profile.distances_m[profile.distances_m.length - 1];
  const length = last ?? trail.length_m;
  const lengthText =
    length === null || length === undefined
      ? t('unknown')
      : formatLength(length, t, (value, options) => format.number(value, options));
  const hasGaps = profile.elevations_m.some((value) => value === null);
  const lines = width > 0 ? segments(profile, width, min, span) : [];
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
        style={styles.chart}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        {width > 0 ? (
          <Svg width={width} height={CHART_HEIGHT}>
            <Line x1={0} y1={CHART_HEIGHT - 0.5} x2={width} y2={CHART_HEIGHT - 0.5} stroke={palette.border} />
            {lines.map((points, index) => {
              const first = points[0] ?? '0,0';
              const last = points[points.length - 1] ?? first;
              const line = `M${points.join('L')}`;
              const area = `${line}L${last.split(',')[0]},${CHART_HEIGHT}L${first.split(',')[0]},${CHART_HEIGHT}Z`;
              return (
                <Path key={`a${index}`} d={area} fill={palette.brand} fillOpacity={0.14} stroke="none" />
              );
            })}
            {lines.map((points, index) => (
              <Path
                key={`l${index}`}
                d={`M${points.join('L')}`}
                fill="none"
                stroke={palette.brand}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
          </Svg>
        ) : null}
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
  chart: { height: CHART_HEIGHT },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  axisText: { fontSize: 13, lineHeight: 18 },
});
