import { radii } from '@montaro/tokens';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { StatusIcon } from '@/components/ui/StatusIcon';
import { useTranslations } from 'use-intl';

import { fetchTrail, trailKey } from '@/features/trail/api';
import { usePreferences } from '@/providers/preferences';

import { MarkingBadge } from './MarkingBadge';
import type { TappedTrail } from './trailFeature';

export const TOUCH_MIN = 48;

type Translate = ReturnType<typeof useTranslations>;

const KNOWN_COLORS = ['red', 'blue', 'yellow'];
const KNOWN_SHAPES = ['stripe', 'cross', 'triangle', 'dot'];

/** Shapes whose Romanian name is masculine/neuter (triunghi, punct). */
const MASCULINE_SHAPES: ReadonlySet<string> = new Set(['triangle', 'dot']);

/** Romanian agrees the colour with the shape: "bandă roșie", "cruce albastră", "punct galben". */
export function markingText(t: Translate, shape: string, color: string): string {
  const known = KNOWN_COLORS.includes(color);
  if (KNOWN_SHAPES.includes(shape)) {
    if (known) return t(`trail.markingShapes.${shape}`, {
        // „bandă/cruce roșie” but „triunghi/punct roșu”: the colour agrees with the shape.
        color: t(`trail.${MASCULINE_SHAPES.has(shape) ? 'colorsMasculine' : 'colors'}.${color}`),
      });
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

function formatDuration(t: Translate, seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return t('trail.unknown');
  const total = Math.round(seconds / 60 / 5) * 5;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? (m > 0 ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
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
  // The details the tile doesn't carry (photo, area, time), as the web's map card (#1069).
  const detail = useQuery({
    queryKey: trailKey(trail.slug),
    queryFn: ({ signal }) => fetchTrail(trail.slug, signal),
    staleTime: 5 * 60_000,
  });
  const cover = detail.data?.cover ?? null;
  const area = detail.data?.areas.find((a) => a.name)?.name ?? null;
  // The tile may not carry the numbers; the trail's own record does.
  const lengthM = trail.lengthM ?? detail.data?.length_m ?? null;
  const ascentM = trail.ascentM ?? detail.data?.ascent_m ?? null;
  return (
    <View
      accessibilityViewIsModal={false}
      accessibilityLabel={t('trail.sheetLabel')}
      style={[styles.sheet, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      <View style={styles.row}>
        <View style={[styles.photo, { backgroundColor: palette['surface-muted'] }]}>
          {cover ? (
            <Image
              source={{ uri: cover.urls.medium_1024 }}
              accessibilityIgnoresInvertColors
              accessibilityLabel={cover.alt_text ?? undefined}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          ) : null}
        </View>
        <View style={styles.body}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
              {trail.name ?? t('trail.unnamed')}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('trail.close')}
              onPress={onClose}
              hitSlop={4}
              style={styles.close}
            >
              <StatusIcon glyph="✕" color={palette.text} size={20} />
            </Pressable>
          </View>
          <MarkingBadge
            shape={trail.markingShape}
            color={trail.markingColor}
            label={marking}
            textColor={palette.text}
          />
          {area ? (
            <Text style={[styles.area, { color: palette['text-muted'] }]} numberOfLines={1}>
              {area}
            </Text>
          ) : null}
          <View style={styles.facts}>
            <Fact label={t('trail.length')} value={formatLength(t, lengthM, locale)} />
            <Fact
              label={t('trail.ascent')}
              value={
                ascentM === null
                  ? t('trail.unknown')
                  : t('trail.m', { value: Math.round(ascentM).toLocaleString(locale) })
              }
            />
            <Fact
              label={t('trail.duration')}
              value={detail.isPending ? '…' : formatDuration(t, detail.data?.duration_s)}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('trail.open')}
            onPress={() => onOpen(trail.slug)}
            style={[styles.open, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.openLabel, { color: palette['on-accent'] }]}>
              {t('trail.open')}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    borderWidth: 1,
    borderRadius: radii.card,
    padding: 10,
  },
  row: { flexDirection: 'row', gap: 12 },
  photo: { width: '38%', minHeight: 170, borderRadius: radii.sm, overflow: 'hidden' },
  body: { flex: 1, gap: 8 },
  area: { fontSize: 13 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: '700', lineHeight: 21 },
  close: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    marginTop: -8,
    marginRight: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeGlyph: { fontSize: 18 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4 },
  fact: { gap: 2 },
  factLabel: { fontSize: 12 },
  factValue: { fontSize: 15, fontWeight: '700' },
  open: {
    minHeight: 44,
    borderRadius: radii.control,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  openLabel: { fontSize: 16, fontWeight: '700' },
});
