import { GeoJSONSource, Layer, type CameraRef } from '@maplibre/maplibre-react-native';
import { type ReactNode, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { MontaroMapView } from '@/features/map';
import { MARKING_FILL } from '@/features/map/MarkingBadge';
import { usePreferences } from '@/providers/preferences';

import type { TrailDetail } from './api';
import { boundsOf } from './format';

const MAP_HEIGHT = 300;
const FIT_PADDING = { top: 40, right: 40, bottom: 40, left: 40 };

/**
 * The trail on the Muntaro map. The geometry is a `MultiLineString`, so the parts stay separate:
 * a gap in OpenStreetMap is left empty, never joined by a line.
 */
export function TrailMapView({ trail }: { trail: TrailDetail }): ReactNode {
  const t = useTranslations('mobile-trail');
  const { palette } = usePreferences();
  const cameraRef = useRef<CameraRef>(null);
  const geometry = trail.geometry;
  const bounds = useMemo(() => (geometry ? boundsOf(geometry.coordinates) : null), [geometry]);
  const fill = MARKING_FILL[trail.marking?.color ?? 'unknown'] ?? MARKING_FILL.unknown ?? '#6B7A70';

  useEffect(() => {
    if (!bounds) return;
    const timer = setTimeout(
      () => cameraRef.current?.fitBounds(bounds, { padding: FIT_PADDING, duration: 0 }),
      300,
    );
    return () => clearTimeout(timer);
  }, [bounds]);

  const pois = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: [...trail.pois]
        .sort((a, b) => a.distance_along_m - b.distance_along_m)
        .map((poi, index) => ({
          type: 'Feature' as const,
          id: index + 1,
          properties: { number: index + 1, name: poi.name ?? '' },
          geometry: { type: 'Point' as const, coordinates: poi.geometry.coordinates },
        })),
    }),
    [trail.pois],
  );

  if (!geometry || !bounds) {
    return (
      <View style={[styles.empty, { borderColor: palette.border }]} accessible>
        <Text style={[styles.emptyText, { color: palette.text }]}>{t('map.noGeometry')}</Text>
      </View>
    );
  }

  return (
    <View
      style={[styles.map, { borderColor: palette.border }]}
      accessibilityLabel={t('map.label')}
    >
      <MontaroMapView cameraRef={cameraRef} attributionInset={12}>
        <GeoJSONSource id="trail-route" data={{ type: 'Feature', properties: {}, geometry }}>
          <Layer
            id="trail-route-casing"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': '#FFFFFF', 'line-width': 8 }}
          />
          <Layer
            id="trail-route-line"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': fill, 'line-width': 4 }}
          />
        </GeoJSONSource>
        {pois.features.length > 0 ? (
          <GeoJSONSource id="trail-pois" data={pois}>
            <Layer
              id="trail-pois-circle"
              type="circle"
              paint={{
                'circle-radius': 7,
                'circle-color': '#101915',
                'circle-stroke-color': '#FFFFFF',
                'circle-stroke-width': 2,
              }}
            />
          </GeoJSONSource>
        ) : null}
      </MontaroMapView>
    </View>
  );
}

const styles = StyleSheet.create({
  map: { height: MAP_HEIGHT, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  empty: { borderWidth: 1, borderRadius: 16, padding: 16 },
  emptyText: { fontSize: 15 },
});
