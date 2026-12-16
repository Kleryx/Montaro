import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { MarkingBadge } from '@/features/map/MarkingBadge';
import { usePreferences } from '@/providers/preferences';

import type { TrailSummary } from './api';
import { formatAscent, formatDuration, formatLength, markingText } from './format';

export const TOUCH_MIN = 48;

function Fact({ label, value }: { label: string; value: string }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={styles.fact}>
      <Text style={[styles.factLabel, { color: palette['text-muted'] }]}>{label}</Text>
      <Text style={[styles.factValue, { color: palette.text }]}>{value}</Text>
    </View>
  );
}

/** A trail in the results: name, marking (symbol and text), length, ascent and duration. */
export function TrailCard({
  trail,
  badge,
  onOpen,
}: {
  trail: TrailSummary;
  badge?: string;
  onOpen(slug: string): void;
}): ReactNode {
  const t = useTranslations('mobile-explore');
  const { palette, locale } = usePreferences();
  const marking = markingText(t, trail.marking);
  const length = formatLength(t, trail.length_m, locale);
  const ascent = formatAscent(t, trail.ascent_m, locale);
  const duration = formatDuration(t, trail.duration_s);
  const label = `${trail.name}. ${marking}. ${t('card.length')}: ${length}. ${t('card.ascent')}: ${ascent}. ${t('card.duration')}: ${duration}.`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t('card.open', { name: trail.name })}
      onPress={() => onOpen(trail.slug)}
      style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      <Text style={[styles.name, { color: palette.text }]} numberOfLines={2}>
        {trail.name}
      </Text>
      {badge ? (
        <Text style={[styles.badge, { color: palette['text-muted'] }]}>{badge}</Text>
      ) : null}
      <MarkingBadge
        shape={trail.marking?.shape ?? 'unknown'}
        color={trail.marking?.color ?? 'unknown'}
        label={marking}
        textColor={palette.text}
      />
      <View style={styles.facts} importantForAccessibility="no-hide-descendants">
        <Fact label={t('card.length')} value={length} />
        <Fact label={t('card.ascent')} value={ascent} />
        <Fact label={t('card.duration')} value={duration} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: TOUCH_MIN,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  name: { fontSize: 18, fontWeight: '700' },
  badge: { fontSize: 14 },
  facts: { flexDirection: 'row', gap: 20, flexWrap: 'wrap' },
  fact: { gap: 2 },
  factLabel: { fontSize: 13 },
  factValue: { fontSize: 16, fontWeight: '600' },
});
