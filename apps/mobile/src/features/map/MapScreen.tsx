import type { CameraRef, MapRef, PressEvent } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import * as WebBrowser from 'expo-web-browser';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { type NativeSyntheticEvent, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { webUrl } from '@/features/auth/config';
import { usePreferences } from '@/providers/preferences';
import { useTabBarSpace } from '@/lib/tab-bar-space';

import {
  availableToggles,
  type Basemap,
  DEFAULT_CHOICES,
  enabledGroupsFor,
  groupsWithData,
  type LayerChoices,
  loadLayerChoices,
  saveLayerChoices,
} from './layerChoices';
import { LayersPanel } from './LayersPanel';
import { MapControls } from './MapControls';
import { MontaroMapView } from './MontaroMapView';
import { TrailHighlight, TrailPickCard, useTrailPick } from './TrailPick';
import { afterCompass, nextTrackingMode, type TrackingMode } from './tracking';

type Permission = 'unknown' | 'granted' | 'denied';

/** The Map screen: user position with direction, tracking modes, layers and the trail card. */
export function MapScreen({ children }: { children?: ReactNode }): ReactNode {
  const t = useTranslations('mobile-map');
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const space = useTabBarSpace();
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);

  const [mode, setMode] = useState<TrackingMode>('free');
  const [permission, setPermission] = useState<Permission>('unknown');
  const [bearing, setBearing] = useState(0);
  const [layersOpen, setLayersOpen] = useState(false);
  const [choices, setChoices] = useState<LayerChoices>(DEFAULT_CHOICES);
  const [sources, setSources] = useState<Record<string, string | null | undefined>>({});
  const pick = useTrailPick(mapRef);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void loadLayerChoices().then((saved) => {
      if (alive) setChoices(saved);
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

  // A peak (or another page) can open the map at a place: `/?lon=…&lat=…&zoom=…` (#1483).
  const params = useLocalSearchParams<{ lon?: string; lat?: string; zoom?: string }>();
  useEffect(() => {
    const lon = Number(params.lon);
    const lat = Number(params.lat);
    if (!params.lon || !params.lat || !Number.isFinite(lon) || !Number.isFinite(lat)) return;
    const zoom = Number(params.zoom);
    setMode('free');
    const timer = setTimeout(() => {
      cameraRef.current?.flyTo({ center: [lon, lat], zoom: Number.isFinite(zoom) ? zoom : 13 });
    }, 300);
    return () => clearTimeout(timer);
  }, [params.lon, params.lat, params.zoom]);

  const onCompass = useCallback(() => {
    cameraRef.current?.easeTo({ bearing: 0 });
    setMode((current) => afterCompass(current));
  }, []);

  // MapLibre Native can't raise the terrain yet, so 3D opens the web map (MapLibre GL JS) in the
  // in-app browser, at the same place, already in 3D (`?3d=1`). It needs internet.
  const onTerrain = useCallback(async () => {
    setMessage(null);
    try {
      const [center, zoom] = await Promise.all([
        mapRef.current?.getCenter(),
        mapRef.current?.getZoom(),
      ]);
      const hash =
        center && zoom !== undefined
          ? `#map=${zoom.toFixed(2)}/${center[1].toFixed(5)}/${center[0].toFixed(5)}`
          : '';
      await WebBrowser.openBrowserAsync(webUrl(`/explore?3d=1${hash}`, locale));
    } catch {
      setMessage(t('terrain.openFailed'));
    }
  }, [locale, t]);

  const updateChoices = useCallback((change: (current: LayerChoices) => LayerChoices) => {
    setChoices((current) => {
      const next = change(current);
      void saveLayerChoices(next).catch(() => undefined);
      return next;
    });
  }, []);
  const onToggle = useCallback(
    (id: string, shown: boolean) =>
      updateChoices((current) => ({ ...current, shown: { ...current.shown, [id]: shown } })),
    [updateChoices],
  );
  const onBasemap = useCallback(
    (basemap: Basemap) => updateChoices((current) => ({ ...current, basemap })),
    [updateChoices],
  );
  const enabledGroups = enabledGroupsFor(choices);

  const onPress = useCallback(
    (event: NativeSyntheticEvent<PressEvent>) => {
      const [x, y] = event.nativeEvent.point;
      void pick.pickAt(x, y);
    },
    [pick.pickAt],
  );

  const openTrail = useCallback(
    (slug: string) => {
      router.push({ pathname: '/trail/[slug]', params: { slug } });
    },
    [router],
  );

  return (
    <View style={[styles.fill, { backgroundColor: palette.bg }]}>
      <MontaroMapView
        enabledGroups={enabledGroups}
        basemap={choices.basemap}
        onSources={setSources}
        trackingMode={mode}
        onTrackingModeChange={setMode}
        showUserLocation={permission === 'granted'}
        terrain3d={false}
        onPress={onPress}
        onBearingChange={setBearing}
        mapRef={mapRef}
        cameraRef={cameraRef}
      >
        <TrailHighlight slugs={pick.highlighted} />
        {children}
      </MontaroMapView>
      {message ? (
        <View
          accessibilityRole="alert"
          style={[styles.message, { top: insets.top + 8, backgroundColor: palette.warning }]}
        >
          <IconText glyph="⚠" style={[styles.messageText, { color: palette['on-warning'] }]}>
            {message}
          </IconText>
        </View>
      ) : null}
      {layersOpen ? (
        <View style={[styles.panel, { bottom: 88 + space }]}>
          <LayersPanel
            choices={choices}
            toggles={availableToggles(sources)}
            activeGroups={groupsWithData(enabledGroups, sources)}
            onBasemap={onBasemap}
            onToggle={onToggle}
            onClose={() => setLayersOpen(false)}
          />
        </View>
      ) : null}
      <TrailPickCard pick={pick} onOpen={openTrail} />
      <View style={[styles.controls, { bottom: 16 + space }]} pointerEvents="box-none">
        <MapControls
          mode={mode}
          bearing={bearing}
          onLocate={() => void onLocate()}
          onCompass={onCompass}
          onLayers={() => setLayersOpen((open) => !open)}
          layersOpen={layersOpen}
          terrain3d={false}
          onTerrain={() => void onTerrain()}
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
