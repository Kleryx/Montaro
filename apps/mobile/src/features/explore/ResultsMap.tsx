import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { MontaroMapView } from '@/features/map/MontaroMapView';
import { usePreferences } from '@/providers/preferences';

import type { TrailSummary } from './api';

/** Start points of the trails that have one; trails without a known start are not drawn. */
export function startPoints(trails: readonly TrailSummary[]) {
  const features = [];
  for (const trail of trails) {
    const coordinates = trail.start?.coordinates;
    if (trail.start?.type !== 'Point' || !coordinates) continue;
    const [lon, lat] = coordinates;
    if (typeof lon !== 'number' || typeof lat !== 'number') continue;
    features.push({
      type: 'Feature' as const,
      properties: { id: trail.id, name: trail.name },
      geometry: { type: 'Point' as const, coordinates: [lon, lat] },
    });
  }
  return { type: 'FeatureCollection' as const, features };
}

/** The Map mode of the results: a dot at the start of each trail that has a known start. */
export function ResultsMap({ trails }: { trails: readonly TrailSummary[] }): ReactNode {
  const t = useTranslations('mobile-explore');
  const { palette } = usePreferences();
  const collection = startPoints(trails);
  const shown = collection.features.length;
  const note =
    shown === 0
      ? t('map.noPositions')
      : shown < trails.length
        ? t('map.partial', { shown, total: trails.length })
        : null;
  return (
    <View style={styles.fill} accessibilityLabel={t('map.label')}>
      <MontaroMapView>
        <GeoJSONSource id="explore-results" data={collection}>
          <Layer
            id="explore-results-dots"
            type="circle"
            style={{
              circleRadius: 8,
              circleColor: '#D7263D',
              circleStrokeColor: '#FFFFFF',
              circleStrokeWidth: 2,
            }}
          />
        </GeoJSONSource>
      </MontaroMapView>
      {note ? (
        <View style={[styles.note, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.noteText, { color: palette.text }]}>{note}</Text>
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
