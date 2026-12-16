import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { LIMIT_OPTIONS_GB } from './constants';
import { estimateRegion, formatSize } from './estimate';
import { needsUpdate } from './service';
import { parseBbox, type Region } from './store';
import { useOfflineRegions } from './useOfflineRegions';

/** The ratio shown while a download runs; never 100% before the pack says it is complete. */
export function progressPercent(region: Region): number {
  const bbox = parseBbox(region.bboxJson);
  if (!bbox) return 0;
  const estimated = estimateRegion(bbox, region.minZoom, region.maxZoom).bytes;
  if (estimated <= 0) return 0;
  return Math.min(99, Math.round((region.sizeBytes / estimated) * 100));
}

function Button({
  label,
  onPress,
  primary = false,
  accessibilityLabel,
}: {
  label: string;
  onPress(): void;
  primary?: boolean;
  accessibilityLabel?: string;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={[
        styles.button,
        {
          backgroundColor: primary ? palette.brand : palette.surface,
          borderColor: primary ? palette.brand : palette['border-strong'],
        },
      ]}
    >
      <Text style={{ color: primary ? palette['on-brand'] : palette.text, fontWeight: '700' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function RegionItem({
  region,
  updateAvailable,
  onPause,
  onResume,
  onUpdate,
  onDelete,
}: {
  region: Region;
  updateAvailable: boolean;
  onPause(): void;
  onResume(): void;
  onUpdate(): void;
  onDelete(): void;
}): ReactNode {
  const t = useTranslations('mobile-offline');
  const { palette, locale } = usePreferences();
  const size = formatSize(region.sizeBytes, locale);
  const sizeText = `${size.value} ${size.unit}`;
  const updated = new Date(region.updatedAt).toLocaleDateString(locale);
  const percent = region.status === 'downloading' || region.status === 'paused'
    ? progressPercent(region)
    : null;
  const statusText = t(`status.${region.status}`);
  return (
    <View
      accessible
      accessibilityLabel={`${region.name}. ${statusText}. ${t('list.size', { size: sizeText })}`}
      style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      <Text accessibilityRole="header" style={[styles.name, { color: palette.text }]}>
        {region.name}
      </Text>
      <Text style={{ color: palette.text }}>
        {region.status === 'error' ? '⚠ ' : region.status === 'ready' ? '✓ ' : ''}
        {statusText}
        {percent !== null ? ` · ${t('list.percent', { percent })}` : ''}
      </Text>
      <Text style={{ color: palette['text-muted'] }}>{t('list.size', { size: sizeText })}</Text>
      <Text style={{ color: palette['text-muted'] }}>
        {t('list.updated', { date: updated })}
      </Text>
      {percent !== null ? (
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: percent }}
          style={[styles.track, { backgroundColor: palette['surface-muted'] }]}
        >
          <View
            style={[styles.fill, { width: `${percent}%`, backgroundColor: palette.brand }]}
          />
        </View>
      ) : null}
      {updateAvailable ? (
        <Text style={{ color: palette.text, fontWeight: '600' }}>{t('list.updateAvailable')}</Text>
      ) : null}
      <View style={styles.row}>
        {region.status === 'downloading' ? (
          <Button
            label={t('actions.pause')}
            accessibilityLabel={t('actions.pauseNamed', { name: region.name })}
            onPress={onPause}
          />
        ) : null}
        {region.status === 'paused' || region.status === 'error' ? (
          <Button
            label={region.status === 'error' ? t('actions.retry') : t('actions.resume')}
            accessibilityLabel={t('actions.resumeNamed', { name: region.name })}
            onPress={onResume}
            primary
          />
        ) : null}
        {updateAvailable ? (
          <Button
            label={t('actions.update')}
            accessibilityLabel={t('actions.updateNamed', { name: region.name })}
            onPress={onUpdate}
            primary
          />
        ) : null}
        <Button
          label={t('actions.delete')}
          accessibilityLabel={t('actions.deleteNamed', { name: region.name })}
          onPress={onDelete}
        />
      </View>
    </View>
  );
}

/** The offline regions screen: storage limit, downloaded regions and "download a new area". */
export function OfflineRegions(): ReactNode {
  const t = useTranslations('mobile-offline');
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const state = useOfflineRegions();
  const used = formatSize(state.usedBytes, locale);

  const confirmDelete = (region: Region): void => {
    Alert.alert(t('delete.title', { name: region.name }), t('delete.message'), [
      { text: t('delete.cancel'), style: 'cancel' },
      {
        text: t('actions.delete'),
        style: 'destructive',
        onPress: () => void state.remove(region.id),
      },
    ]);
  };

  return (
    <ScrollView
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.container}
    >
      <Text style={{ color: palette['text-muted'] }}>{t('intro')}</Text>
      <Button
        primary
        label={t('list.new')}
        onPress={() => router.push('/offline/new')}
      />
      {state.error ? (
        <IconText glyph="⚠"
          accessibilityRole="alert"
          style={[styles.alert, { backgroundColor: palette.warning, color: palette['on-warning'] }]}
        >
          {t(`errors.${state.error}`)}
        </IconText>
      ) : null}
      <View style={styles.limit}>
        <Text accessibilityRole="header" style={[styles.name, { color: palette.text }]}>
          {t('limit.title')}
        </Text>
        <Text style={{ color: palette.text }}>
          {t('limit.used', { used: `${used.value} ${used.unit}`, limit: `${state.limitGb} GB` })}
        </Text>
        <View accessibilityRole="radiogroup" style={styles.row}>
          {LIMIT_OPTIONS_GB.map((gb) => {
            const selected = gb === state.limitGb;
            return (
              <Pressable
                key={gb}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={t('limit.option', { gb })}
                onPress={() => state.changeLimit(gb)}
                style={[
                  styles.button,
                  {
                    borderColor: selected ? palette.brand : palette['border-strong'],
                    backgroundColor: selected ? palette['surface-muted'] : palette.surface,
                  },
                ]}
              >
                <Text style={{ color: palette.text, fontWeight: selected ? '700' : '400' }}>
                  {selected ? '✓ ' : ''}
                  {gb} GB
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {state.regions.length === 0 ? (
        <Text style={{ color: palette.text }}>{t('list.empty')}</Text>
      ) : (
        state.regions.map((region) => (
          <RegionItem
            key={region.id}
            region={region}
            updateAvailable={needsUpdate(region, state.currentVersion)}
            onPause={() => void state.pause(region.id)}
            onResume={() => void state.resume(region.id)}
            onUpdate={() => void state.update(region.id)}
            onDelete={() => confirmDelete(region)}
          />
        ))
      )}
      <Text style={[styles.attribution, { color: palette['text-muted'] }]}>
        {t('attribution')}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
  name: { fontSize: 18, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  button: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8 },
  alert: { padding: 10, borderRadius: 12, fontWeight: '600' },
  limit: { gap: 6 },
  attribution: { fontSize: 12, marginTop: 8 },
});
