import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { formatMeters } from './format';

const BARS = 60;
const HEIGHT = 80;

/** A simple altitude profile: bars from the lowest to the highest point. Unknown when there is none. */
export function ElevationProfile({
  elevations,
}: {
  elevations: readonly (number | null)[] | null;
}): ReactNode {
  const t = useTranslations('mobile-activities');
  const { palette, locale } = usePreferences();
  const known = (elevations ?? []).filter((value): value is number => value !== null);
  if (known.length < 2) {
    return <Text style={{ color: palette.text }}>{t('profile.unknown')}</Text>;
  }
  const min = Math.min(...known);
  const max = Math.max(...known);
  const span = max - min;
  const bars: number[] = [];
  const count = Math.min(BARS, known.length);
  for (let i = 0; i < count; i += 1) {
    const value = known[Math.min(known.length - 1, Math.floor(i * (known.length / count)))]!;
    bars.push(span === 0 ? 0.5 : (value - min) / span);
  }
  return (
    <View
      accessible
      accessibilityLabel={t('profile.a11y', {
        min: formatMeters(t, min, locale),
        max: formatMeters(t, max, locale),
      })}
      style={styles.wrap}
    >
      <View style={styles.bars}>
        {bars.map((ratio, index) => (
          <View
            key={index}
            style={[
              styles.bar,
              { height: 6 + ratio * (HEIGHT - 6), backgroundColor: palette.brand },
            ]}
          />
        ))}
      </View>
      <View style={styles.labels}>
        <Text style={{ color: palette['text-muted'] }}>
          {t('profile.min', { value: formatMeters(t, min, locale) })}
        </Text>
        <Text style={{ color: palette['text-muted'] }}>
          {t('profile.max', { value: formatMeters(t, max, locale) })}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: HEIGHT, gap: 1 },
  bar: { flex: 1, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  labels: { flexDirection: 'row', justifyContent: 'space-between' },
});
