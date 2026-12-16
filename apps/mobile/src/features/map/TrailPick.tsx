import { Layer, type MapRef } from '@maplibre/maplibre-react-native';
import { trailColor, trailWidth } from '@montaro/map-style';
import { radii } from '@montaro/tokens';
import { type ReactNode, type RefObject, useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { StatusIcon } from '@/components/ui/StatusIcon';
import { Text } from '@/components/ui/Text';
import { usePreferences } from '@/providers/preferences';

import { MARKING_FILL, MarkingPlate } from './MarkingBadge';
import {
  HIT_SLOP_PX,
  SHARED_LINE_PX,
  TRAIL_LINE_LAYERS,
  type TappedTrail,
  uniqueTrails,
} from './trailFeature';
import { markingText, TrailSheet } from './TrailSheet';

/**
 * The trails under a tap, like the web map (#1085, #1186): first the ones that share the line right
 * under the finger (several trails on one stretch overlap exactly); if none, the nearest within the
 * finger's reach.
 */
export async function trailsAt(map: MapRef | null, x: number, y: number): Promise<TappedTrail[]> {
  if (!map) return [];
  const box = (r: number): [[number, number], [number, number]] => [
    [x - r, y - r],
    [x + r, y + r],
  ];
  const close = uniqueTrails(
    await map.queryRenderedFeatures(box(SHARED_LINE_PX), { layers: TRAIL_LINE_LAYERS }),
  );
  if (close.length > 0) return close;
  const near = uniqueTrails(
    await map.queryRenderedFeatures(box(HIT_SLOP_PX), { layers: TRAIL_LINE_LAYERS }),
  );
  return near.slice(0, 1);
}

/** What was picked on the map: one trail (its card), or the trails of a shared line (a list). */
export function useTrailPick(mapRef: RefObject<MapRef | null>) {
  const [selected, setSelected] = useState<TappedTrail | null>(null);
  const [variants, setVariants] = useState<TappedTrail[] | null>(null);

  const show = useCallback((trails: readonly TappedTrail[]) => {
    if (trails.length === 1) {
      setVariants(null);
      setSelected(trails[0] ?? null);
    } else if (trails.length > 1) {
      setSelected(null);
      setVariants([...trails]);
    } else {
      setSelected(null);
      setVariants(null);
    }
  }, []);

  const pickAt = useCallback(
    async (x: number, y: number) => {
      try {
        show(await trailsAt(mapRef.current, x, y));
      } catch {
        show([]);
      }
    },
    [mapRef, show],
  );

  const close = useCallback(() => show([]), [show]);
  const highlighted = selected ? [selected.slug] : (variants ?? []).map((trail) => trail.slug);
  return { selected, variants, highlighted, show, pickAt, select: setSelected, close };
}

/**
 * The picked trails drawn over the others, as on the web: a white casing and the trail's own
 * marking colour, wider and opaque. It reads the style's `trails` source, under the marking icons.
 */
export function TrailHighlight({ slugs }: { slugs: readonly string[] }): ReactNode {
  if (slugs.length === 0) return null;
  const filter = ['in', ['get', 'slug'], ['literal', [...slugs]]];
  return (
    <>
      <Layer
        id="pick-highlight-casing"
        type="line"
        source="trails"
        source-layer="trail_lines"
        beforeId="trails-marking-symbols"
        filter={filter as never}
        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
        paint={{ 'line-color': '#FFFFFF', 'line-width': trailWidth(6) as never }}
      />
      <Layer
        id="pick-highlight-line"
        type="line"
        source="trails"
        source-layer="trail_lines"
        beforeId="trails-marking-symbols"
        filter={filter as never}
        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
        paint={{
          'line-color': trailColor() as never,
          'line-opacity': 1,
          'line-width': trailWidth(3) as never,
        }}
      />
    </>
  );
}

/** The trails of a shared line, to pick one (#1085). */
function VariantsCard({
  trails,
  onPick,
  onClose,
}: {
  trails: readonly TappedTrail[];
  onPick(trail: TappedTrail): void;
  onClose(): void;
}): ReactNode {
  const t = useTranslations('mobile-map');
  const { palette, locale } = usePreferences();
  return (
    <View
      accessibilityLabel={t('trail.variants.label')}
      style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[styles.headTitle, { color: palette['text-muted'] }]}>
          {t('trail.variants.title', { count: trails.length })}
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
      <ScrollView style={styles.list} contentContainerStyle={styles.listBody}>
        {trails.map((trail) => {
          const marking = markingText(t, trail.markingShape, trail.markingColor);
          const length =
            trail.lengthM === null
              ? null
              : trail.lengthM >= 1000
                ? t('trail.km', {
                    value: (trail.lengthM / 1000).toLocaleString(locale, { maximumFractionDigits: 1 }),
                  })
                : t('trail.m', { value: Math.round(trail.lengthM).toLocaleString(locale) });
          return (
            <Pressable
              key={trail.slug}
              accessibilityRole="button"
              accessibilityLabel={`${trail.name ?? t('trail.unnamed')}, ${marking}`}
              onPress={() => onPick(trail)}
              style={({ pressed }) => [
                styles.row,
                { borderColor: palette.border, backgroundColor: pressed ? palette['surface-muted'] : palette.surface },
              ]}
            >
              <MarkingPlate
                shape={trail.markingShape}
                fill={MARKING_FILL[trail.markingColor] ?? MARKING_FILL.unknown ?? '#6B7A70'}
                size={26}
              />
              <View style={styles.rowText}>
                <Text numberOfLines={2} style={[styles.rowName, { color: palette.text }]}>
                  {trail.name ?? t('trail.unnamed')}
                </Text>
                <Text numberOfLines={1} style={[styles.rowMeta, { color: palette['text-muted'] }]}>
                  {length ? `${marking} · ${length}` : marking}
                </Text>
              </View>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={palette['text-muted']} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="m9 6 6 6-6 6" />
              </Svg>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** The card of the pick, at the top of the map, full width (#1354). */
export function TrailPickCard({
  pick,
  onOpen,
  top,
}: {
  pick: ReturnType<typeof useTrailPick>;
  onOpen(slug: string): void;
  /** Distance from the top of the map; under the status bar by default. */
  top?: number;
}): ReactNode {
  const insets = useSafeAreaInsets();
  if (!pick.selected && !pick.variants) return null;
  return (
    <View style={[styles.top, { top: top ?? insets.top + 8 }]} pointerEvents="box-none">
      {pick.selected ? (
        <TrailSheet trail={pick.selected} onOpen={onOpen} onClose={pick.close} />
      ) : pick.variants ? (
        <VariantsCard trails={pick.variants} onPick={pick.select} onClose={pick.close} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: 12, right: 12 },
  card: { borderWidth: 1, borderRadius: radii.card, padding: 10, gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headTitle: { flex: 1, fontSize: 14, fontWeight: '600' },
  close: { width: 40, height: 40, marginRight: -6, alignItems: 'center', justifyContent: 'center' },
  list: { maxHeight: 320 },
  listBody: { gap: 6 },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderRadius: radii.control,
  },
  rowText: { flex: 1, gap: 2 },
  rowName: { fontSize: 15, fontWeight: '700' },
  rowMeta: { fontSize: 13 },
});
