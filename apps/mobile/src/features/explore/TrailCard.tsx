import type { ReactNode } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { MarkingBadge } from '@/features/map/MarkingBadge';
import { CardHeart } from '@/features/more/account-screens';
import { usePreferences } from '@/providers/preferences';

import type { TrailSummary } from './api';
import { formatAscent, formatDuration, formatLength, markingText } from './format';

export const TOUCH_MIN = 48;

/** The web's effort colours: green, ochre, orange, red. */
export const EFFORT_COLORS: Record<number, string> = {
  1: '#2E7D32',
  2: '#C99700',
  3: '#BF4A00',
  4: '#B3261E',
};

function Fact({ label, value }: { label: string; value: string }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={styles.fact}>
      <Text style={[styles.factLabel, { color: palette['text-muted'] }]}>{label}</Text>
      <Text style={[styles.factValue, { color: palette.text }]}>{value}</Text>
    </View>
  );
}

/**
 * A trail in the results: its photo, name, effort, marking (symbol and text), length, ascent and
 * duration, with the favourite heart in the photo's corner (#1483).
 */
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
  const cover = trail.cover?.urls?.thumb_400 ?? trail.cover?.urls?.medium_1024 ?? null;
  const effort =
    trail.effort != null && t.has(`filters.effort.${trail.effort}`) ? t(`filters.effort.${trail.effort}`) : null;
  const label = `${trail.name}. ${effort ? `${effort}. ` : ''}${marking}. ${t('card.length')}: ${length}. ${t('card.ascent')}: ${ascent}. ${t('card.duration')}: ${duration}.`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t('card.open', { name: trail.name })}
      onPress={() => onOpen(trail.slug)}
      style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      {cover ? (
        <Image
          source={{ uri: cover }}
          style={styles.cover}
          accessibilityIgnoresInvertColors
          accessible={false}
        />
      ) : null}
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={[styles.name, { color: palette.text }]} numberOfLines={2}>
            {trail.name}
          </Text>
          {cover ? null : <CardHeart trailId={trail.id} />}
        </View>
        {badge ? (
          <Text style={[styles.badge, { color: palette['text-muted'] }]}>{badge}</Text>
        ) : null}
        {effort ? (
          <View style={styles.effortRow}>
            <View style={[styles.effortDot, { backgroundColor: EFFORT_COLORS[trail.effort ?? 0] }]} />
            <Text style={[styles.effortText, { color: palette.text }]}>{effort}</Text>
          </View>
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
      </View>
      {cover ? (
        <View style={styles.heart}>
          <CardHeart trailId={trail.id} />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: TOUCH_MIN,
    borderWidth: 1,
    borderRadius: 16,
    overflow: 'hidden',
  },
  cover: { width: '100%', height: 150 },
  body: { padding: 14, gap: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, justifyContent: 'space-between' },
  heart: { position: 'absolute', top: 10, right: 10 },
  effortRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  effortDot: { width: 10, height: 10, borderRadius: 5 },
  effortText: { fontSize: 14, fontWeight: '600' },
  name: { fontSize: 18, fontWeight: '700', flex: 1 },
  badge: { fontSize: 14 },
  facts: { flexDirection: 'row', gap: 20, flexWrap: 'wrap' },
  fact: { gap: 2 },
  factLabel: { fontSize: 13 },
  factValue: { fontSize: 16, fontWeight: '600' },
});
