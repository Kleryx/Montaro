import { TOUCH_TARGET } from '@montaro/tokens';
import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { Switch } from '@/components/ui/Switch';
import { Text, TextInput } from '@/components/ui/Text';
import { useFormatter, useTranslations } from 'use-intl';

import { MontaroMapView } from '@/features/map';
import { usePreferences } from '@/providers/preferences';

import { LOCATION_PROFILES, openLocationSettings, type PermissionOutcome } from '../location';
import { formatDuration, formatPace } from './format';
import { ActivityPayloadError } from './payload';
import type { RecorderErrorCode } from './recorder';
import { paceSecondsPerKm } from './stats';
import { ACTIVITY_TYPES, DEFAULT_TYPE, VISIBILITIES, type ActivityType, type Visibility } from './types';
import { useNow, useRecorder } from './useRecorder';
import { Button, Choice, Stat } from './ui';
import { IconText } from '@/components/ui/StatusIcon';

type Denied = Extract<PermissionOutcome, { status: 'denied' }>;

function firstParam(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first && first.length > 0 ? first : null;
}

/** The Record tab: idle -> recording -> paused -> finished, with the interrupted-recording prompt. */
export function RecordScreen(): ReactNode {
  const t = useTranslations('mobile-recording');
  const format = useFormatter();
  const { palette } = usePreferences();
  const { recorder, snapshot } = useRecorder();
  const params = useLocalSearchParams<{ planId?: string; trailId?: string }>();
  const planId = firstParam(params.planId);
  const trailId = firstParam(params.trailId);

  const { machine } = snapshot;
  const running = machine.status === 'recording' || machine.status === 'paused';
  const now = useNow(running);

  const [type, setType] = useState<ActivityType>(DEFAULT_TYPE);
  const [denied, setDenied] = useState<Denied | null>(null);
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const notification = useMemo(
    () => ({ title: t('notification.title'), body: t('notification.body') }),
    [t],
  );

  // When the form opens, the name starts as "<type> <date>"; the user can change it.
  useEffect(() => {
    if (machine.status !== 'finished') return;
    setType(recorder.activityType);
    setVisibility('private');
    setSaveError(null);
    const when = format.dateTime(machine.startedAt ?? Date.now(), { dateStyle: 'medium' });
    setName(`${t(`types.${recorder.activityType}`)} ${when}`);
    // Only when the status changes to finished.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [machine.status]);

  const errorText = (code: RecorderErrorCode | string): string =>
    t(`errors.${code}` as 'errors.save_failed');

  async function onStart(): Promise<void> {
    setSavedNotice(false);
    const result = await recorder.start(type, notification);
    setDenied(result.status === 'denied' ? result : null);
  }

  function onSave(): void {
    setSaveError(null);
    try {
      recorder.save({ name, type, visibility, planId, trailId });
      setSavedNotice(true);
    } catch (error) {
      setSaveError(error instanceof ActivityPayloadError ? error.code : 'save_failed');
    }
  }

  function onDiscard(): void {
    Alert.alert(t('finished.discardTitle'), t('finished.discardMessage'), [
      { text: t('finished.cancel'), style: 'cancel' },
      {
        text: t('finished.discardConfirm'),
        style: 'destructive',
        onPress: () => void recorder.discard(),
      },
    ]);
  }

  const { stats } = machine;
  const unknown = t('stats.unknown');
  const km = (meters: number): string =>
    t('stats.km', { value: format.number(meters / 1000, { maximumFractionDigits: 2 }) });
  const metres = (value: number | null): string =>
    value === null ? unknown : t('stats.m', { value: format.number(Math.round(value)) });
  const pace = paceSecondsPerKm(stats);
  const elapsedMs = machine.startedAt === null ? 0 : now - machine.startedAt;
  const trackJson = useMemo(
    () => ({
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'LineString' as const, coordinates: snapshot.track as [number, number][] },
    }),
    [snapshot.track, snapshot.machine.stats.count],
  );

  const textColor = { color: palette.text };
  const mutedColor = { color: palette['text-muted'] };

  const errorBlock = snapshot.error ? (
    <Text accessibilityRole="alert" style={{ color: palette['critical-text'], fontWeight: '600' }}>
      {errorText(snapshot.error)}
    </Text>
  ) : null;

  // --- interrupted recording found at start ---------------------------------
  if (machine.status === 'interrupted') {
    return (
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.title, textColor]}>
          {t('interrupted.title')}
        </Text>
        <Text style={[styles.body, mutedColor]}>{t('interrupted.message')}</Text>
        {errorBlock}
        <Button label={t('interrupted.continue')} onPress={() => void recorder.resume(notification)} />
        <Button
          label={t('interrupted.save')}
          kind="secondary"
          onPress={() => void recorder.finish()}
        />
        <Button label={t('interrupted.discard')} kind="danger" onPress={onDiscard} />
      </ScrollView>
    );
  }

  // --- finished: name, type, visibility, save ------------------------------
  if (machine.status === 'finished') {
    return (
      <ScrollView
        style={{ backgroundColor: palette.bg }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text accessibilityRole="header" style={[styles.title, textColor]}>
          {t('finished.title')}
        </Text>
        <View style={styles.statsGrid}>
          <Stat label={t('stats.distance')} value={km(stats.distanceM)} />
          <Stat label={t('stats.movingTime')} value={formatDuration(stats.movingMs)} />
          <Stat label={t('stats.ascent')} value={metres(stats.ascentM)} />
        </View>
        <Text style={[styles.label, textColor]}>{t('finished.name')}</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          maxLength={120}
          accessibilityLabel={t('finished.name')}
          style={[
            styles.input,
            { color: palette.text, backgroundColor: palette.surface, borderColor: palette['border-strong'] },
          ]}
        />
        <Text style={[styles.label, textColor]}>{t('finished.type')}</Text>
        <View accessibilityRole="radiogroup" style={styles.row}>
          {ACTIVITY_TYPES.map((value) => (
            <Choice
              key={value}
              label={t(`types.${value}`)}
              selected={type === value}
              onPress={() => setType(value)}
            />
          ))}
        </View>
        <Text style={[styles.label, textColor]}>{t('visibility.label')}</Text>
        <View accessibilityRole="radiogroup" style={styles.row}>
          {VISIBILITIES.map((value) => (
            <Choice
              key={value}
              label={t(`visibility.${value}`)}
              selected={visibility === value}
              onPress={() => setVisibility(value)}
            />
          ))}
        </View>
        <Text style={[styles.hint, mutedColor]}>{t('visibility.hint')}</Text>
        {saveError ? (
          <Text accessibilityRole="alert" style={{ color: palette['critical-text'], fontWeight: '600' }}>
            {errorText(saveError)}
          </Text>
        ) : null}
        <Button label={t('finished.save')} onPress={onSave} />
        <Button label={t('finished.discard')} kind="danger" onPress={onDiscard} />
      </ScrollView>
    );
  }

  // --- recording / paused: map + live statistics ---------------------------
  if (running) {
    const paused = machine.status === 'paused';
    return (
      <View style={[styles.fill, { backgroundColor: palette.bg }]}>
        <View style={styles.map} accessibilityLabel={t('map.trackA11y')}>
          <MontaroMapView showUserLocation trackingMode="follow">
            {snapshot.track.length >= 2 ? (
              <GeoJSONSource id="recording-track" data={trackJson}>
                <Layer
                  id="recording-track-line"
                  type="line"
                  style={{ lineColor: palette.brand, lineWidth: 5, lineCap: 'round', lineJoin: 'round' }}
                />
              </GeoJSONSource>
            ) : null}
          </MontaroMapView>
        </View>
        <ScrollView contentContainerStyle={styles.panel}>
          <IconText
            glyph={paused ? '⏸' : '●'}
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            style={[styles.status, textColor]}
          >
            {paused ? t('status.paused') : t('status.recording')}
          </IconText>
          {paused && machine.pauseReason === 'auto' ? (
            <Text style={[styles.hint, mutedColor]}>{t('status.autoPaused')}</Text>
          ) : null}
          {errorBlock}
          <View style={styles.statsGrid}>
            <Stat label={t('stats.distance')} value={km(stats.distanceM)} />
            <Stat label={t('stats.movingTime')} value={formatDuration(stats.movingMs)} />
            <Stat label={t('stats.elapsed')} value={formatDuration(elapsedMs)} />
            <Stat label={t('stats.ascent')} value={metres(stats.ascentM)} />
            <Stat label={t('stats.elevation')} value={metres(stats.eleM)} />
            <Stat
              label={t('stats.pace')}
              value={pace === null ? unknown : t('stats.pace_per_km', { value: formatPace(pace) })}
            />
          </View>
          <View style={styles.row}>
            {paused ? (
              <Button label={t('actions.resume')} onPress={() => void recorder.resume(notification)} />
            ) : (
              <Button label={t('actions.pause')} kind="secondary" onPress={() => recorder.pause()} />
            )}
            <Button label={t('actions.finish')} kind="danger" onPress={() => void recorder.finish()} />
          </View>
        </ScrollView>
      </View>
    );
  }

  // --- idle ----------------------------------------------------------------
  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={[styles.title, textColor]}>
        {t('title')}
      </Text>
      {savedNotice ? (
        <IconText glyph="✓" accessibilityRole="alert" style={[styles.body, textColor]}>
          {t('finished.saved')}
        </IconText>
      ) : null}
      <Text style={[styles.label, textColor]}>{t('idle.typeLabel')}</Text>
      <View accessibilityRole="radiogroup" style={styles.row}>
        {ACTIVITY_TYPES.map((value) => (
          <Choice
            key={value}
            label={t(`types.${value}`)}
            selected={type === value}
            onPress={() => setType(value)}
          />
        ))}
      </View>
      <Text style={[styles.label, textColor]}>{t('idle.profileLabel')}</Text>
      <View accessibilityRole="radiogroup" style={styles.row}>
        {LOCATION_PROFILES.map((value) => (
          <Choice
            key={value}
            label={t(`idle.profile.${value}`)}
            hint={t(`idle.profile.${value}Hint`)}
            selected={snapshot.profile === value}
            onPress={() => void recorder.setProfile(value, notification)}
          />
        ))}
      </View>
      <Text style={[styles.hint, mutedColor]}>
        {t(`idle.profile.${snapshot.profile}Hint`)}
      </Text>
      <View style={styles.switchRow}>
        <View style={styles.fill}>
          <Text style={[styles.label, textColor]}>{t('idle.autoPause')}</Text>
          <Text style={[styles.hint, mutedColor]}>{t('idle.autoPauseHint')}</Text>
        </View>
        <Switch
          accessibilityLabel={t('idle.autoPause')}
          value={machine.autoPause}
          onValueChange={(value) => void recorder.setAutoPause(value)}
        />
      </View>
      <Text style={[styles.hint, mutedColor]}>{t('idle.permissionNote')}</Text>
      {denied ? (
        <View style={styles.denied}>
          <Text accessibilityRole="alert" style={{ color: palette['critical-text'], fontWeight: '600' }}>
            {denied.step === 'foreground' ? t('permission.foreground') : t('permission.background')}
          </Text>
          <Button label={t('permission.openSettings')} kind="secondary" onPress={() => void openLocationSettings()} />
        </View>
      ) : null}
      {errorBlock}
      <Button
        label={denied ? t('permission.retry') : t('idle.start')}
        onPress={() => void onStart()}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  map: { flex: 2 },
  panel: { padding: 16, gap: 12 },
  content: { padding: 16, gap: 12 },
  title: { fontSize: 24, fontWeight: '700' },
  status: { fontSize: 18, fontWeight: '700' },
  label: { fontSize: 16, fontWeight: '600' },
  body: { fontSize: 16 },
  hint: { fontSize: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH_TARGET },
  input: {
    minHeight: TOUCH_TARGET,
    borderWidth: 2,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  denied: { gap: 8 },
});
