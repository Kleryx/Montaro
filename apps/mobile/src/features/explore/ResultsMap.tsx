import { type CameraRef, Layer, type MapRef, type PressEvent } from '@maplibre/maplibre-react-native';
import { trailColor, trailWidth } from '@montaro/map-style';
import { useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef } from 'react';
import { type NativeSyntheticEvent, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { Text } from '@/components/ui/Text';
import { MontaroMapView } from '@/features/map/MontaroMapView';
import { TrailHighlight, TrailPickCard, useTrailPick } from '@/features/map/TrailPick';
import { usePreferences } from '@/providers/preferences';
import { useTabBarSpace } from '@/lib/tab-bar-space';

import type { TrailSummary } from './api';

/** West, south, east, north around the trails' start points; `null` when none is known. */
export function startBounds(
  trails: readonly TrailSummary[],
): [number, number, number, number] | null {
  let box: [number, number, number, number] | null = null;
  for (const trail of trails) {
    const coordinates = trail.start?.coordinates;
    if (trail.start?.type !== 'Point' || !coordinates) continue;
    const [lon, lat] = coordinates;
    if (typeof lon !== 'number' || typeof lat !== 'number') continue;
    box = box
      ? [Math.min(box[0], lon), Math.min(box[1], lat), Math.max(box[2], lon), Math.max(box[3], lat)]
      : [lon, lat, lon, lat];
  }
  return box;
}

/**
 * The Map mode of the results (#1354): the trails found are drawn whole, in their marking colour,
 * over the see-through others; a tap opens the card of a trail (or the list, on a shared stretch).
 */
export function ResultsMap({ trails }: { trails: readonly TrailSummary[] }): ReactNode {
  const space = useTabBarSpace();
  const t = useTranslations('mobile-explore');
  const { palette } = usePreferences();
  const router = useRouter();
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const pick = useTrailPick(mapRef);
  const ids = useMemo(() => trails.map((trail) => trail.id), [trails]);
  const box = startBounds(trails);
  // Compared by value: the same results fetched again (back from a trail) keep the camera still.
  const boundsKey = box ? box.map((n) => n.toFixed(4)).join(',') : '';
  const bounds = useMemo(() => box, [boundsKey]);

  // The camera goes to the results, every time the list changes.
  useEffect(() => {
    if (!bounds) return;
    const timer = setTimeout(() => {
      cameraRef.current?.fitBounds(bounds, {
        padding: { top: 60, right: 60, bottom: 60, left: 60 },
        duration: 600,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [bounds]);

  const onPress = useCallback(
    (event: NativeSyntheticEvent<PressEvent>) => {
      const [x, y] = event.nativeEvent.point;
      void pick.pickAt(x, y);
    },
    [pick.pickAt],
  );

  const filter = ['in', ['get', 'trail_id'], ['literal', ids]];
  return (
    <View style={styles.fill} accessibilityLabel={t('map.label')}>
      <MontaroMapView mapRef={mapRef} cameraRef={cameraRef} onPress={onPress}>
        {ids.length > 0 ? (
          <Layer
            id="explore-results-line"
            type="line"
            source="trails"
            source-layer="trail_lines"
            beforeId="trails-marking-symbols"
            filter={filter as never}
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color': trailColor() as never,
              'line-opacity': 1,
              'line-width': trailWidth(1) as never,
            }}
          />
        ) : null}
        <TrailHighlight slugs={pick.highlighted} />
      </MontaroMapView>
      <TrailPickCard
        pick={pick}
        top={8}
        onOpen={(slug) => router.push({ pathname: '/trail/[slug]', params: { slug } })}
      />
      {ids.length === 0 ? (
        <View style={[styles.note, { bottom: 12 + space, backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.noteText, { color: palette.text }]}>{t('map.noPositions')}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  note: { position: 'absolute', left: 12, right: 12, bottom: 12, borderWidth: 1, borderRadius: 12, padding: 10 },
  noteText: { fontSize: 14 },
});
