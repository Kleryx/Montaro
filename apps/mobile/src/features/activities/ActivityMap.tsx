import { GeoJSONSource, Layer, type CameraRef } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { MontaroMapView } from '@/features/map';
import { usePreferences } from '@/providers/preferences';

const FIT_PADDING = { top: 40, right: 40, bottom: 40, left: 40 };

function boundsOf(coordinates: readonly (readonly number[])[]): [number, number, number, number] | null {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const point of coordinates) {
    const lon = point[0];
    const lat = point[1];
    if (lon === undefined || lat === undefined) continue;
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return Number.isFinite(west) ? [west, south, east, north] : null;
}

/** The route of the activity on the Muntaro map; without a geometry it says so. */
export function ActivityMap({
  coordinates,
}: {
  coordinates: readonly (readonly number[])[] | null;
}): ReactNode {
  const t = useTranslations('mobile-activities');
  const { palette } = usePreferences();
  const cameraRef = useRef<CameraRef>(null);
  const bounds = useMemo(
    () => (coordinates && coordinates.length >= 2 ? boundsOf(coordinates) : null),
    [coordinates],
  );

  useEffect(() => {
    if (!bounds) return undefined;
    const timer = setTimeout(
      () => cameraRef.current?.fitBounds(bounds, { padding: FIT_PADDING, duration: 0 }),
      300,
    );
    return () => clearTimeout(timer);
  }, [bounds]);

  if (!coordinates || !bounds) {
    return (
      <View style={[styles.empty, { borderColor: palette.border }]} accessible>
        <Text style={{ color: palette.text }}>{t('map.noGeometry')}</Text>
      </View>
    );
  }
  return (
    <View style={[styles.map, { borderColor: palette.border }]} accessibilityLabel={t('map.label')}>
      <MontaroMapView cameraRef={cameraRef} attributionInset={12}>
        <GeoJSONSource
          id="activity-route"
          data={{
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates: coordinates.map((c) => [c[0]!, c[1]!]) },
          }}
        >
          <Layer
            id="activity-route-casing"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': '#FFFFFF', 'line-width': 8 }}
          />
          <Layer
            id="activity-route-line"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': '#D7263D', 'line-width': 4 }}
          />
        </GeoJSONSource>
      </MontaroMapView>
    </View>
  );
}

const styles = StyleSheet.create({
  map: { height: 300, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  empty: { borderWidth: 1, borderRadius: 16, padding: 16 },
});
