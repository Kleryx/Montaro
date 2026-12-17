import {
  Camera,
  Map,
  UserLocation,
  type CameraRef,
  type MapRef,
  type PressEvent,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import type { MapTheme } from '@montaro/map-style';
import { type ReactNode, type Ref, useEffect } from 'react';
import { type NativeSyntheticEvent, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';
import { useTabBarSpace } from '@/lib/tab-bar-space';

import { MapAttribution } from './MapAttribution';
import { fromCameraTracking, toCameraTracking, type TrackingMode } from './tracking';
import type { Basemap } from './layerChoices';
import { useMapStyle } from './useMapStyle';

/** Center of Romania, shown until the user's position or another camera is set. */
const ROMANIA_CENTER: [number, number] = [24.9, 45.9];
const ROMANIA_ZOOM = 6;

export interface MontaroMapViewProps {
  /** Layer groups shown; every group when omitted. */
  enabledGroups?: readonly string[];
  trackingMode?: TrackingMode;
  onTrackingModeChange?(mode: TrackingMode): void;
  /** Draws the position of the user (needs location permission). */
  showUserLocation?: boolean;
  onPress?(event: NativeSyntheticEvent<PressEvent>): void;
  onBearingChange?(bearing: number): void;
  mapRef?: Ref<MapRef>;
  cameraRef?: Ref<CameraRef>;
  /** Extra layers from other features (navigation, alerts…): sources, layers, annotations. */
  children?: ReactNode;
  /** 3D terrain on (the camera tilt is set by the screen, through `cameraRef`). */
  terrain3d?: boolean;
  /** Space on the left of the attribution, in points. */
  attributionInset?: number;
  /** The base map chosen in the layers panel (#1354); the drawn map when omitted. */
  basemap?: Basemap;
  /** Called with the map sources once the style is ready (which layers have data). */
  onSources?(sources: Record<string, string | null | undefined>): void;
}

/**
 * The Muntaro map: MapLibre with the shared Outdoor style (`@montaro/map-style`) in the app theme
 * and language, read from a local file so it also works without internet. Other screens reuse it
 * and pass their own layers as children.
 */
export function MontaroMapView({
  enabledGroups,
  trackingMode = 'free',
  onTrackingModeChange,
  showUserLocation = false,
  onPress,
  onBearingChange,
  mapRef,
  cameraRef,
  children,
  attributionInset = 12,
  terrain3d = false,
  basemap = 'map',
  onSources,
}: MontaroMapViewProps): ReactNode {
  const t = useTranslations('mobile-map');
  const { palette, theme, locale } = usePreferences();
  const insets = useSafeAreaInsets();
  const space = useTabBarSpace();
  const { state, reload } = useMapStyle(
    theme as MapTheme,
    locale,
    enabledGroups,
    terrain3d,
    basemap,
  );
  const readySources = state.status === 'ready' ? state.style.config.sources : null;
  useEffect(() => {
    if (readySources) onSources?.(readySources);
  }, [readySources, onSources]);

  if (state.status === 'loading') {
    return (
      <View style={[styles.fill, styles.center, { backgroundColor: palette.bg }]}>
        <Text accessibilityRole="progressbar" style={[styles.message, { color: palette.text }]}>
          {t('loading')}
        </Text>
      </View>
    );
  }

  if (state.status === 'error') {
    const message =
      state.code === 'style_write_failed'
        ? t('errors.style')
        : state.code === 'provider_not_configured'
          ? t('errors.notConfigured')
          : t('errors.unavailable');
    return (
      <View style={[styles.fill, styles.center, { backgroundColor: palette.bg }]}>
        <Text accessibilityRole="alert" style={[styles.message, { color: palette.text }]}>
          {message}
        </Text>
        <Text
          accessibilityRole="button"
          onPress={reload}
          style={[styles.retry, { backgroundColor: palette.brand, color: palette['on-brand'] }]}
        >
          {t('retry')}
        </Text>
      </View>
    );
  }

  const { styleUri, config, source } = state.style;
  const maxBounds = config.max_bounds;
  return (
    <View style={styles.fill}>
      <Map
        // A TextureView draws under the Android navigation bar like the rest of the screen; the
        // default SurfaceView left a light band there, under the floating menu.
        androidView="texture"
        style={styles.fill}
        mapStyle={styleUri}
        attribution={false}
        logo={false}
        compass={false}
        scaleBar
        scaleBarPosition={{ top: insets.top + 8, left: 12 }}
        onPress={onPress}
        onRegionIsChanging={(event) => onBearingChange?.(event.nativeEvent.bearing)}
        onRegionDidChange={(event: NativeSyntheticEvent<ViewStateChangeEvent>) =>
          onBearingChange?.(event.nativeEvent.bearing)
        }
        ref={mapRef}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{ center: ROMANIA_CENTER, zoom: ROMANIA_ZOOM }}
          maxBounds={[
            [maxBounds[0], maxBounds[1]],
            [maxBounds[2], maxBounds[3]],
          ]}
          trackUserLocation={toCameraTracking(trackingMode)}
          onTrackUserLocationChange={(event) =>
            onTrackingModeChange?.(fromCameraTracking(event.nativeEvent.trackUserLocation))
          }
        />
        {showUserLocation ? <UserLocation heading accuracy animated /> : null}
        {children}
      </Map>
      {terrain3d && !config.sources.terrain ? (
        <View
          accessibilityRole="alert"
          style={[styles.notice, { top: insets.top + 104, backgroundColor: palette.warning }]}
        >
          <IconText glyph="⚠" style={[styles.noticeText, { color: palette['on-warning'] }]}>
            {t('terrain.unavailable')}
          </IconText>
        </View>
      ) : null}
      {source === 'cache' ? (
        <View
          accessibilityRole="alert"
          style={[styles.notice, { top: insets.top + 56, backgroundColor: palette.warning }]}
        >
          <IconText glyph="⚠" style={[styles.noticeText, { color: palette['on-warning'] }]}>
            {t('offlineCached')}
          </IconText>
        </View>
      ) : null}
      <View
        pointerEvents="box-none"
        style={[styles.attribution, { left: attributionInset, bottom: 8 + space }]}
      >
        <MapAttribution texts={config.attribution} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  message: { fontSize: 16, textAlign: 'center' },
  retry: {
    minHeight: 48,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
    fontSize: 16,
    fontWeight: '700',
    overflow: 'hidden',
    textAlignVertical: 'center',
  },
  notice: {
    position: 'absolute',
    left: 12,
    right: 12,
    padding: 10,
    borderRadius: 12,
  },
  noticeText: { fontSize: 14, fontWeight: '600' },
  attribution: { position: 'absolute', right: 84 },
});
