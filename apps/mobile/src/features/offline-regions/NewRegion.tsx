import type { MapRef } from '@maplibre/maplibre-react-native';
import { useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Switch } from '@/components/ui/Switch';
import { Text, TextInput } from '@/components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { loadCachedConfig, MontaroMapView } from '@/features/map';
import { usePreferences } from '@/providers/preferences';

import {
  DEFAULT_MAX_ZOOM,
  EXTENDED_MAX_ZOOM,
  MAX_NAME_LENGTH,
  MAX_REGION_SIDE_KM,
  MIN_ZOOM,
} from './constants';
import { bboxSizeKm, checkDownload, formatSize, gbToBytes, type Bbox } from './estimate';
import { createServiceDeps, currentNetwork } from './runtime';
import { OfflineRegionError, startRegion, usedBytes } from './service';
import { getDatabase, getLimitGb, listRegions } from './store';

type Visible = { bbox: Bbox } | { error: true } | null;

/** Chooses the visible rectangle of the map as a new region, with the estimated size. */
export function NewRegion(): ReactNode {
  const t = useTranslations('mobile-offline');
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapRef>(null);
  const [name, setName] = useState('');
  const [wifiOnly, setWifiOnly] = useState(true);
  const [extended, setExtended] = useState(false);
  const [visible, setVisible] = useState<Visible>(null);
  const [maxBounds, setMaxBounds] = useState<Bbox | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [estimateText, setEstimateText] = useState<string | null>(null);

  const maxZoom = extended ? EXTENDED_MAX_ZOOM : DEFAULT_MAX_ZOOM;

  useEffect(() => {
    let alive = true;
    void loadCachedConfig().then((config) => {
      if (alive && config) setMaxBounds(config.max_bounds);
    });
    return () => {
      alive = false;
    };
  }, []);

  const readBounds = useCallback(async () => {
    try {
      const bounds = await mapRef.current?.getBounds();
      if (!bounds) return;
      const [west, south, east, north] = bounds;
      setVisible({ bbox: [west, south, east, north] });
    } catch {
      setVisible({ error: true });
    }
  }, []);

  // Recompute the check and the estimate whenever the rectangle or the options change.
  useEffect(() => {
    if (!visible || 'error' in visible) {
      setCode(visible ? 'bounds_unavailable' : null);
      setEstimateText(null);
      return;
    }
    const db = getDatabase();
    const result = checkDownload({
      name: 'x',
      bbox: visible.bbox,
      minZoom: MIN_ZOOM,
      maxZoom,
      maxBounds,
      freeBytes: Number.POSITIVE_INFINITY,
      usedBytes: usedBytes(listRegions(db)),
      limitBytes: gbToBytes(getLimitGb(db)),
    });
    if (result.estimate) {
      const size = formatSize(result.estimate.bytes, locale);
      setEstimateText(t('new.estimate', { size: `${size.value} ${size.unit}` }));
    } else {
      setEstimateText(null);
    }
    setCode(result.ok ? null : result.code);
  }, [visible, maxZoom, maxBounds, locale, t]);

  const download = useCallback(async () => {
    if (!visible || 'error' in visible) {
      setCode('bounds_unavailable');
      return;
    }
    setBusy(true);
    setCode(null);
    try {
      const deps = createServiceDeps(locale, {
        title: t('notification.title'),
        body: (regionName) => t('notification.body', { name: regionName }),
      });
      await startRegion(
        deps,
        { name, bbox: visible.bbox, minZoom: MIN_ZOOM, maxZoom, wifiOnly },
        await currentNetwork(),
      );
      router.back();
    } catch (error) {
      setCode(error instanceof OfflineRegionError ? error.code : 'download_failed');
    } finally {
      setBusy(false);
    }
  }, [visible, locale, t, name, maxZoom, wifiOnly, router]);

  const size = visible && !('error' in visible) ? bboxSizeKm(visible.bbox) : null;

  return (
    <View style={[styles.fill, { backgroundColor: palette.bg }]}>
      <View style={styles.map}>
        <MontaroMapView mapRef={mapRef} onBearingChange={() => void readBounds()} />
      </View>
      <View
        style={[
          styles.panel,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
            paddingBottom: insets.bottom + 12,
          },
        ]}
      >
        <Text style={{ color: palette['text-muted'] }}>
          {t('new.hint', { max: MAX_REGION_SIDE_KM })}
        </Text>
        <TextInput
          accessibilityLabel={t('new.nameLabel')}
          placeholder={t('new.namePlaceholder')}
          placeholderTextColor={palette['text-muted']}
          maxLength={MAX_NAME_LENGTH}
          value={name}
          onChangeText={setName}
          style={[styles.input, { color: palette.text, borderColor: palette['border-strong'] }]}
        />
        <View style={styles.switchRow}>
          <Text style={[styles.switchLabel, { color: palette.text }]}>{t('new.wifiOnly')}</Text>
          <Switch
            accessibilityLabel={t('new.wifiOnly')}
            value={wifiOnly}
            onValueChange={setWifiOnly}
            trackColor={{ false: palette['border-strong'], true: palette.brand }}
          />
        </View>
        <View style={styles.switchRow}>
          <Text style={[styles.switchLabel, { color: palette.text }]}>
            {t('new.extendedZoom', { zoom: EXTENDED_MAX_ZOOM })}
          </Text>
          <Switch
            accessibilityLabel={t('new.extendedZoom', { zoom: EXTENDED_MAX_ZOOM })}
            value={extended}
            onValueChange={setExtended}
            trackColor={{ false: palette['border-strong'], true: palette.brand }}
          />
        </View>
        <Text style={{ color: palette.text }}>
          {t('new.zoomRange', { min: MIN_ZOOM, max: maxZoom })}
          {size
            ? ` · ${t('new.areaSize', {
                width: Math.round(size.widthKm),
                height: Math.round(size.heightKm),
              })}`
            : ''}
        </Text>
        {estimateText ? <Text style={{ color: palette.text }}>{estimateText}</Text> : null}
        {code ? (
          <Text
            accessibilityRole="alert"
            style={[styles.alert, { backgroundColor: palette.warning, color: palette['on-warning'] }]}
          >
            {'⚠ '}
            {t(`errors.${code}`, { max: MAX_REGION_SIDE_KM })}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          onPress={() => void download()}
          style={[styles.button, { backgroundColor: palette.brand, opacity: busy ? 0.6 : 1 }]}
        >
          <Text style={{ color: palette['on-brand'], fontWeight: '700' }}>
            {busy ? t('new.starting') : t('new.start')}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => void readBounds()}
          style={[styles.button, { borderColor: palette['border-strong'], borderWidth: 1 }]}
        >
          <Text style={{ color: palette.text, fontWeight: '700' }}>{t('new.refresh')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  map: { flex: 1 },
  panel: { padding: 12, gap: 8, borderTopWidth: 1 },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, fontSize: 16 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  switchLabel: { flex: 1, paddingRight: 12 },
  button: {
    minHeight: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  alert: { padding: 10, borderRadius: 12, fontWeight: '600' },
});
