import type { CameraRef, MapRef, PressEvent } from '@maplibre/maplibre-react-native';
import { ALL_LAYER_GROUPS } from '@montaro/map-style';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { type NativeSyntheticEvent, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { enabledGroupsFrom, LayersPanel, toggleGroup } from './LayersPanel';
import { MapControls } from './MapControls';
import { MontaroMapView } from './MontaroMapView';
import { loadDisabledGroups, saveDisabledGroups, TERRAIN_PITCH } from './styleCache';
import { TrailSheet } from './TrailSheet';
import { afterCompass, nextTrackingMode, type TrackingMode } from './tracking';
import { firstTrail, HIT_SLOP_PX, TRAIL_LINE_LAYERS, type TappedTrail } from './trailFeature';

type Permission = 'unknown' | 'granted' | 'denied';

/** The Map screen: user position with direction, tracking modes, layers and the trail card. */
export function MapScreen({ children }: { children?: ReactNode }): ReactNode {
  const t = useTranslations('mobile-map');
  const { palette } = usePreferences();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);

  const [mode, setMode] = useState<TrackingMode>('free');
  const [permission, setPermission] = useState<Permission>('unknown');
  const [bearing, setBearing] = useState(0);
  const [layersOpen, setLayersOpen] = useState(false);
  const [terrain3d, setTerrain3d] = useState(false);
  const [disabled, setDisabled] = useState<string[]>([]);
  const [trail, setTrail] = useState<TappedTrail | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void loadDisabledGroups().then((groups) => {
      if (alive) setDisabled(groups);
    });
    void Location.getForegroundPermissionsAsync()
      .then((result) => {
        if (alive && result.granted) setPermission('granted');
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const onLocate = useCallback(async () => {
    setMessage(null);
    let granted = permission === 'granted';
    if (!granted) {
      try {
        granted = (await Location.requestForegroundPermissionsAsync()).granted;
      } catch {
        setMessage(t('tracking.unavailable'));
        return;
      }
      setPermission(granted ? 'granted' : 'denied');
      if (!granted) {
        setMessage(t('tracking.denied'));
        return;
      }
    }
    setMode((current) => nextTrackingMode(current));
  }, [permission, t]);

  const onCompass = useCallback(() => {
    cameraRef.current?.easeTo({ bearing: 0 });
    setMode((current) => afterCompass(current));
  }, []);

  // 3D as on the web: terrain raised in the style, and the camera tilted to 60° (back to 0° in 2D).
  const onTerrain = useCallback(() => {
    setTerrain3d((current) => {
      const next = !current;
      cameraRef.current?.easeTo({ pitch: next ? TERRAIN_PITCH : 0 });
      return next;
    });
  }, []);

  const onToggle = useCallback((group: string) => {
    setDisabled((current) => {
      const next = toggleGroup(current, group);
      void saveDisabledGroups(next).catch(() => undefined);
      return next;
    });
  }, []);

  const onPress = useCallback(async (event: NativeSyntheticEvent<PressEvent>) => {
    const [x, y] = event.nativeEvent.point;
    try {
      const features = await mapRef.current?.queryRenderedFeatures(
        [
          [x - HIT_SLOP_PX, y - HIT_SLOP_PX],
          [x + HIT_SLOP_PX, y + HIT_SLOP_PX],
        ],
        { layers: TRAIL_LINE_LAYERS },
      );
      setTrail(firstTrail(features ?? []));
    } catch {
      setTrail(null);
    }
  }, []);

  const openTrail = useCallback(
    (slug: string) => {
      router.push({ pathname: '/trail/[slug]', params: { slug } });
    },
    [router],
  );

  return (
    <View style={[styles.fill, { backgroundColor: palette.bg }]}>
      <MontaroMapView
        enabledGroups={enabledGroupsFrom(ALL_LAYER_GROUPS, disabled)}
        trackingMode={mode}
        onTrackingModeChange={setMode}
        showUserLocation={permission === 'granted'}
        terrain3d={terrain3d}
        onPress={(event) => void onPress(event)}
        onBearingChange={setBearing}
        mapRef={mapRef}
        cameraRef={cameraRef}
      >
        {children}
      </MontaroMapView>
      {message ? (
        <View
          accessibilityRole="alert"
          style={[styles.message, { top: insets.top + 8, backgroundColor: palette.warning }]}
        >
          <Text style={[styles.messageText, { color: palette['on-warning'] }]}>
            {'⚠ '}
            {message}
          </Text>
        </View>
      ) : null}
      {layersOpen ? (
        <View style={styles.panel}>
          <LayersPanel
            disabled={disabled}
            onToggle={onToggle}
            onClose={() => setLayersOpen(false)}
          />
        </View>
      ) : null}
      {trail ? (
        <View style={styles.panel}>
          <TrailSheet trail={trail} onOpen={openTrail} onClose={() => setTrail(null)} />
        </View>
      ) : null}
      <View style={styles.controls} pointerEvents="box-none">
        <MapControls
          mode={mode}
          bearing={bearing}
          onLocate={() => void onLocate()}
          onCompass={onCompass}
          onLayers={() => setLayersOpen((open) => !open)}
          layersOpen={layersOpen}
          terrain3d={terrain3d}
          onTerrain={onTerrain}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  message: { position: 'absolute', left: 12, right: 12, padding: 10, borderRadius: 12 },
  messageText: { fontSize: 14, fontWeight: '600' },
  panel: { position: 'absolute', left: 12, right: 84, bottom: 88 },
  controls: { position: 'absolute', right: 16, bottom: 16 },
});
