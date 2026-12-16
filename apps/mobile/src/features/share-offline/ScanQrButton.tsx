import { GeoJSONSource, Layer, type CameraRef } from '@maplibre/maplibre-react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { MontaroMapView } from '@/features/map';
import { ActionButton, Notice } from '@/features/trail/ui';
import { usePreferences } from '@/providers/preferences';

import { OSM_ATTRIBUTION } from './gpx';
import { decodeRoute, type SharedRoute } from './qr';
import { saveReceivedPlan } from './source';
import { boundsOfLines, lengthM } from './stats';

interface Received {
  route: SharedRoute;
  lengthMeters: number;
}

function ReceivedMap({ route }: { route: SharedRoute }): ReactNode {
  const t = useTranslations('mobile-share-offline');
  const { palette } = usePreferences();
  const cameraRef = useRef<CameraRef>(null);
  const bounds = boundsOfLines(route.lines);
  useEffect(() => {
    if (!bounds) return;
    const timer = setTimeout(
      () =>
        cameraRef.current?.fitBounds(bounds, {
          padding: { top: 40, right: 40, bottom: 40, left: 40 },
          duration: 0,
        }),
      300,
    );
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);
  return (
    <View
      style={[styles.map, { borderColor: palette.border }]}
      accessibilityLabel={t('scan.mapLabel')}
    >
      <MontaroMapView cameraRef={cameraRef} attributionInset={12}>
        <GeoJSONSource
          id="received-route"
          data={{
            type: 'Feature',
            properties: {},
            geometry: { type: 'MultiLineString', coordinates: route.lines.map((l) => [...l]) },
          }}
        >
          <Layer
            id="received-route-casing"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': '#FFFFFF', 'line-width': 8 }}
          />
          <Layer
            id="received-route-line"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': '#6B7A70', 'line-width': 4 }}
          />
        </GeoJSONSource>
      </MontaroMapView>
    </View>
  );
}

/**
 * The "Scan QR code" button of the Saved tab: reads a route sent from another phone with the
 * camera and keeps it as a local plan marked "received". Length is computed here; the ascent is
 * unknown because the code carries no elevation profile.
 */
export function ScanQrButton(): ReactNode {
  const t = useTranslations('mobile-share-offline');
  const { palette, locale } = usePreferences();
  const [permission, requestPermission] = useCameraPermissions();
  const [open, setOpen] = useState(false);
  const [received, setReceived] = useState<Received | null>(null);
  const [error, setError] = useState<'invalid' | 'save_failed' | null>(null);
  const handled = useRef(false);

  const start = (): void => {
    handled.current = false;
    setReceived(null);
    setError(null);
    setOpen(true);
  };

  const onScanned = ({ data }: { data: string }): void => {
    if (handled.current) return;
    const route = decodeRoute(data);
    if (!route) {
      // Not a Muntaro route: keep looking, but tell the person once.
      setError('invalid');
      return;
    }
    handled.current = true;
    const lengthMeters = lengthM(route.lines);
    try {
      saveReceivedPlan(route, lengthMeters, data);
      setError(null);
      setReceived({ route, lengthMeters });
    } catch {
      setError('save_failed');
    }
  };

  const length = received
    ? `${(received.lengthMeters / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })} km`
    : '';

  return (
    <>
      <ActionButton label={t('scan.button')} onPress={start} />
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.modal}>
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
            {t('scan.title')}
          </Text>
          {received ? (
            <>
              <Notice glyph="✓">{t('scan.saved')}</Notice>
              <Text style={[styles.name, { color: palette.text }]}>{received.route.name}</Text>
              <ReceivedMap route={received.route} />
              <Text style={{ color: palette.text }}>{t('scan.length', { value: length })}</Text>
              <Text style={{ color: palette.text }}>{t('scan.ascentUnknown')}</Text>
              <Text style={{ color: palette['text-muted'] }}>{t('scan.noWarranty')}</Text>
              <Text style={{ color: palette['text-muted'] }}>{OSM_ATTRIBUTION}</Text>
            </>
          ) : permission === null ? null : !permission.granted ? (
            <>
              <Notice glyph="ℹ">
                {permission.canAskAgain ? t('scan.permission') : t('scan.permissionDenied')}
              </Notice>
              {permission.canAskAgain ? (
                <ActionButton
                  label={t('scan.allow')}
                  primary
                  onPress={() => void requestPermission()}
                />
              ) : null}
            </>
          ) : (
            <>
              <View style={styles.camera} accessibilityLabel={t('scan.cameraLabel')}>
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={onScanned}
                />
              </View>
              <Text style={{ color: palette.text }}>{t('scan.hint')}</Text>
              {error ? (
                <View accessibilityLiveRegion="polite">
                  <Notice alert>{t(`errors.${error}`)}</Notice>
                </View>
              ) : null}
            </>
          )}
          <ActionButton label={t('close')} primary={!!received} onPress={() => setOpen(false)} />
        </ScrollView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  modal: { padding: 16, gap: 12 },
  title: { fontSize: 22, fontWeight: '700' },
  name: { fontSize: 18, fontWeight: '700' },
  camera: { height: 320, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000000' },
  map: { height: 260, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
});
