import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { MarkingBadge } from './MarkingBadge';
import type { TappedTrail } from './trailFeature';

export const TOUCH_MIN = 48;

type Translate = ReturnType<typeof useTranslations>;

const KNOWN_COLORS = ['red', 'blue', 'yellow'];
const KNOWN_SHAPES = ['stripe', 'cross', 'triangle', 'dot'];

/** Romanian agrees the colour with the shape: "bandă roșie", "cruce albastră", "punct galben". */
export function markingText(t: Translate, shape: string, color: string): string {
  const known = KNOWN_COLORS.includes(color);
  if (KNOWN_SHAPES.includes(shape)) {
    if (known) return t(`trail.markingShapes.${shape}`, { color: t(`trail.colors.${color}`) });
    return t('trail.markingUnknown');
  }
  if (known) return t('trail.markingColorOnly', { color: t(`trail.colorsMasculine.${color}`) });
  return color === 'other' ? t('trail.markingOtherColor') : t('trail.markingUnknown');
}

function formatLength(t: Translate, meters: number | null, locale: string): string {
  if (meters === null) return t('trail.unknown');
  if (meters >= 1000) {
    const km = (meters / 1000).toLocaleString(locale, { maximumFractionDigits: 1 });
    return t('trail.km', { value: km });
  }
  return t('trail.m', { value: Math.round(meters).toLocaleString(locale) });
}

function Fact({ label, value }: { label: string; value: string }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.factLabel, { color: palette['text-muted'] }]}>{label}</Text>
      <Text style={[styles.factValue, { color: palette.text }]}>{value}</Text>
    </View>
  );
}

/** The card that opens at the bottom when a trail line is tapped. */
export function TrailSheet({
  trail,
  onOpen,
  onClose,
}: {
  trail: TappedTrail;
  onOpen(slug: string): void;
  onClose(): void;
}): ReactNode {
  const t = useTranslations('mobile-map');
  const { palette, locale } = usePreferences();
  const marking = markingText(t, trail.markingShape, trail.markingColor);
  return (
    <View
      accessibilityViewIsModal={false}
      accessibilityLabel={t('trail.sheetLabel')}
      style={[styles.sheet, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      <View style={styles.header}>
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: palette.text }]}
          numberOfLines={2}
        >
          {trail.name ?? t('trail.unnamed')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('trail.close')}
          onPress={onClose}
          hitSlop={4}
          style={styles.close}
        >
          <Text style={[styles.closeGlyph, { color: palette.text }]}>✕</Text>
        </Pressable>
      </View>
      <MarkingBadge
        shape={trail.markingShape}
        color={trail.markingColor}
        label={marking}
        textColor={palette.text}
      />
      <View style={styles.facts}>
        <Fact label={t('trail.length')} value={formatLength(t, trail.lengthM, locale)} />
        <Fact
          label={t('trail.ascent')}
          value={
            trail.ascentM === null
              ? t('trail.unknown')
              : t('trail.m', { value: Math.round(trail.ascentM).toLocaleString(locale) })
          }
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('trail.open')}
        onPress={() => onOpen(trail.slug)}
        style={[styles.open, { backgroundColor: palette.brand }]}
      >
        <Text style={[styles.openLabel, { color: palette['on-brand'] }]}>{t('trail.open')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    gap: 12,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  title: { flex: 1, fontSize: 20, fontWeight: '700' },
  close: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    marginTop: -8,
    marginRight: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeGlyph: { fontSize: 18 },
  facts: { flexDirection: 'row', gap: 24 },
  fact: { gap: 2 },
  factLabel: { fontSize: 14 },
  factValue: { fontSize: 18, fontWeight: '600' },
  open: {
    minHeight: TOUCH_MIN,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  openLabel: { fontSize: 16, fontWeight: '700' },
});
