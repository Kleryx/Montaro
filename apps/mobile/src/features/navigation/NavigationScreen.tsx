import { GeoJSONSource, Layer, type CameraRef } from '@maplibre/maplibre-react-native';
import { TOUCH_TARGET } from '@montaro/tokens';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';
import { useFormatter, useTranslations } from 'use-intl';

import { BatteryStatus } from '../battery/BatteryStatus';
import { CompassPanel } from '../compass/CompassPanel';
import { openLocationSettings } from '../location';
import { MontaroMapView, type TrackingMode } from '../map';
import { OffRouteMonitor } from '../off-route/OffRouteMonitor';
import { ReadinessGate } from '../offline-check/ReadinessGate';
import { formatDuration } from '../recording/format';
import { Button, Stat } from '../recording/ui';
import { boundsOf } from '../trail/format';
import { CheckInButton } from '../trip-plan/CheckInButton';
import { VoiceGuidance } from '../voice/VoiceGuidance';
import { usePreferences } from '@/providers/preferences';

import { useKeepScreenOn } from './keepAwake';
import { useNavigationSession, type SessionErrorCode } from './session';
import { usePlanSource, useTrailSource, type NavigationSource, type NavigationTarget } from './source';

const FIT_PADDING = { top: 40, right: 40, bottom: 40, left: 40 };

export interface NavigationScreenProps {
  /** `?trail=<slug>` */
  trail: string | null;
  /** `?plan=<id>` */
  plan: string | null;
}

/** Navigation along a trail or a saved plan; the data comes from the phone when there is no connection. */
export function NavigationScreen({ trail, plan }: NavigationScreenProps): ReactNode {
  if (trail !== null) return <TrailNavigation slug={trail} />;
  if (plan !== null) return <PlanNavigation id={plan} />;
  return <SourceGate source={{ status: 'error', code: 'no_target' }} trail={null} plan={null} />;
}

function TrailNavigation({ slug }: { slug: string }): ReactNode {
  const source = useTrailSource(slug);
  return <SourceGate source={source} trail={slug} plan={null} />;
}

function PlanNavigation({ id }: { id: string }): ReactNode {
  const source = usePlanSource(id);
  return <SourceGate source={source} trail={null} plan={id} />;
}

function SourceGate({
  source,
  trail,
  plan,
}: {
  source: NavigationSource;
  trail: string | null;
  plan: string | null;
}): ReactNode {
  const t = useTranslations('mobile-navigation');
  const { palette } = usePreferences();
  if (source.status === 'loading') {
    return (
      <View style={[styles.center, { backgroundColor: palette.bg }]}>
        <Text accessibilityRole="progressbar" style={[styles.body, { color: palette.text }]}>
          {t('loading')}
        </Text>
      </View>
    );
  }
  if (source.status === 'error') {
    return (
      <View style={[styles.center, { backgroundColor: palette.bg }]}>
        <IconText glyph="⚠" accessibilityRole="alert" style={[styles.body, { color: palette['critical-text'] }]}>
          {t(`errors.${source.code}`)}
        </IconText>
        {source.retry ? <Button label={t('retry')} onPress={source.retry} /> : null}
      </View>
    );
  }
  return <NavigationView target={source.target} trail={trail} plan={plan} />;
}

function NavigationView({
  target,
  trail,
  plan,
}: {
  target: NavigationTarget;
  trail: string | null;
  plan: string | null;
}): ReactNode {
  const t = useTranslations('mobile-navigation');
  const format = useFormatter();
  const router = useRouter();
  const { palette } = usePreferences();
  const cameraRef = useRef<CameraRef>(null);
  const [trackingMode, setTrackingMode] = useState<TrackingMode>('free');

  const notification = useMemo(
    () => ({ title: t('notification.title'), body: t('notification.body') }),
    [t],
  );
  const activityName = useMemo(
    () =>
      `${target.name || t('summary.defaultName')} ${format.dateTime(new Date(), { dateStyle: 'medium' })}`,
    // The name is fixed when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [target.name],
  );
  const session = useNavigationSession(target, { notification, activityName });
  const { phase, progress, options, error, denied, summary } = session;

  useKeepScreenOn(phase === 'navigating' && options.keepAwake, () =>
    session.reportError('keep_awake_failed'),
  );

  const bounds = useMemo(() => boundsOf(target.route.parts), [target.route]);
  useEffect(() => {
    if (!bounds || phase !== 'ready') return undefined;
    const timer = setTimeout(
      () => cameraRef.current?.fitBounds(bounds, { padding: FIT_PADDING, duration: 0 }),
      300,
    );
    return () => clearTimeout(timer);
  }, [bounds, phase]);
  useEffect(() => {
    if (phase === 'navigating') setTrackingMode('heading');
    else setTrackingMode('free');
  }, [phase]);

  const routeJson = useMemo(
    () => ({
      type: 'Feature' as const,
      properties: {},
      geometry: {
        type: 'MultiLineString' as const,
        coordinates: target.route.parts.map((part) => part.map((p) => [p[0] ?? 0, p[1] ?? 0])),
      },
    }),
    [target.route],
  );

  const unknown = t('stats.unknown');
  const km = (meters: number): string =>
    t('units.km', { value: format.number(meters / 1000, { maximumFractionDigits: 2 }) });
  const metres = (value: number | null): string =>
    value === null ? unknown : t('units.m', { value: format.number(Math.round(value)) });
  const errorText = (code: SessionErrorCode): string => t(`errors.${code}`);

  const etaMs = progress?.etaMs ?? null;
  const textColor = { color: palette.text };
  const mutedColor = { color: palette['text-muted'] };

  const errorBlock = error ? (
    <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['critical-text'], fontWeight: '600' }}>
      {errorText(error)}
    </IconText>
  ) : null;

  // --- finished: summary ---------------------------------------------------
  if (phase === 'finished' && summary) {
    return (
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.title, textColor]}>
          {t('summary.title')}
        </Text>
        <Text style={[styles.body, textColor]}>{target.name}</Text>
        <View style={styles.statsGrid}>
          <Stat label={t('summary.distance')} value={km(summary.distanceM)} />
          <Stat
            label={summary.recorded ? t('summary.movingTime') : t('summary.elapsed')}
            value={summary.durationMs === null ? unknown : formatDuration(summary.durationMs)}
          />
          <Stat label={t('summary.ascent')} value={metres(summary.ascentM)} />
        </View>
        {summary.recorded ? (
          summary.saveError ? (
            <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['critical-text'], fontWeight: '600' }}>
              {errorText(summary.saveError)} {t('summary.keptInRecord')}
            </IconText>
          ) : (
            <IconText glyph="✓" accessibilityRole="alert" style={[styles.body, textColor]}>
              {t('summary.saved')}
            </IconText>
          )
        ) : (
          <Text style={[styles.hint, mutedColor]}>{t('summary.notRecorded')}</Text>
        )}
        {errorBlock}
        {summary.activityId ? (
          <Button
            label={t('summary.openActivity')}
            onPress={() => router.push(`/activities/${summary.activityId ?? ''}`)}
          />
        ) : summary.saveError ? (
          <Button
            label={t('summary.openRecord')}
            kind="secondary"
            onPress={() => router.push('/record')}
          />
        ) : null}
        <CheckInButton
          planId={target.kind === 'plan' ? target.id : null}
          trailId={target.kind === 'trail' ? target.id : null}
        />
        <Button label={t('summary.close')} kind="secondary" onPress={() => router.back()} />
      </ScrollView>
    );
  }

  const map = (
    <View style={styles.map} accessibilityLabel={t('map.a11y', { name: target.name })}>
      <MontaroMapView
        showUserLocation
        cameraRef={cameraRef}
        trackingMode={trackingMode}
        onTrackingModeChange={phase === 'navigating' ? setTrackingMode : undefined}
      >
        <GeoJSONSource id="navigation-route" data={routeJson}>
          <Layer
            id="navigation-route-casing"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': '#FFFFFF', 'line-width': 9 }}
          />
          <Layer
            id="navigation-route-line"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': palette.brand, 'line-width': 5 }}
          />
        </GeoJSONSource>
      </MontaroMapView>
    </View>
  );

  // --- ready: options and start --------------------------------------------
  if (phase !== 'navigating') {
    return (
      <View style={[styles.fill, { backgroundColor: palette.bg }]}>
        {map}
        <ScrollView contentContainerStyle={styles.panel}>
          <Text accessibilityRole="header" style={[styles.title, textColor]}>
            {target.name}
          </Text>
          <Text style={[styles.body, mutedColor]}>
            {t('ready.length', { value: km(target.route.totalM) })}
          </Text>
          <OptionRow
            label={t('options.keepAwake')}
            hint={t('options.keepAwakeHint')}
            value={options.keepAwake}
            onChange={(value) => session.setOption('keepAwake', value)}
          />
          <OptionRow
            label={t('options.record')}
            hint={t('options.recordHint')}
            value={options.record}
            onChange={(value) => session.setOption('record', value)}
          />
          <Text style={[styles.hint, mutedColor]}>{t('ready.privacy')}</Text>
          {denied ? (
            <View style={styles.gap}>
              <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['critical-text'], fontWeight: '600' }}>
                {denied.step === 'foreground' ? t('permission.foreground') : t('permission.background')}
              </IconText>
              <Button label={t('permission.openSettings')} kind="secondary" onPress={() => void openLocationSettings()} />
            </View>
          ) : null}
          {errorBlock}
          <ReadinessGate trail={trail} plan={plan}>
            <Button label={t('actions.start')} onPress={() => void session.start()} />
          </ReadinessGate>
        </ScrollView>
      </View>
    );
  }

  // --- navigating: live progress -------------------------------------------
  return (
    <View style={[styles.fill, { backgroundColor: palette.bg }]}>
      {map}
      <ScrollView contentContainerStyle={styles.panel}>
        {progress?.arrived ? (
          <IconText glyph="✓" accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.status, textColor]}>
            {t('arrived')}
          </IconText>
        ) : null}
        {progress === null ? (
          <Text accessibilityLiveRegion="polite" style={[styles.body, mutedColor]}>
            {t('waitingForPosition')}
          </Text>
        ) : null}
        {session.paused ? <Text style={[styles.hint, mutedColor]}>{t('recordingPaused')}</Text> : null}
        {errorBlock}
        <View style={styles.statsGrid}>
          <Stat label={t('stats.covered')} value={progress ? km(progress.coveredM) : unknown} />
          <Stat label={t('stats.remaining')} value={progress ? km(progress.remainingM) : unknown} />
          <Stat label={t('stats.ascentRemaining')} value={progress ? metres(progress.ascentRemainingM) : unknown} />
          <Stat
            label={t('stats.eta')}
            value={
              etaMs === null
                ? unknown
                : format.dateTime(new Date(etaMs), { hour: '2-digit', minute: '2-digit' })
            }
          />
          <Stat label={t('stats.altitude')} value={progress ? metres(progress.altitudeM) : unknown} />
        </View>
        {progress !== null && etaMs === null ? (
          <Text style={[styles.hint, mutedColor]}>{t('stats.etaUnknown')}</Text>
        ) : null}
        <OffRouteMonitor
          offsetM={progress?.offsetM ?? null}
          alongM={progress?.alongM ?? null}
          route={target.route}
        />
        <VoiceGuidance
          remainingM={progress?.remainingM ?? null}
          alongM={progress?.alongM ?? null}
          route={target.route}
        />
        <BatteryStatus etaMs={etaMs} />
        <CompassPanel />
        <View style={styles.row}>
          {trackingMode === 'free' ? (
            <Button label={t('actions.recenter')} kind="secondary" onPress={() => setTrackingMode('heading')} />
          ) : null}
          <Button label={t('actions.finish')} kind="danger" onPress={() => void session.finish()} />
        </View>
      </ScrollView>
    </View>
  );
}

function OptionRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange(value: boolean): void;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={styles.switchRow}>
      <View style={styles.fill}>
        <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
        <Text style={[styles.hint, { color: palette['text-muted'] }]}>{hint}</Text>
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  map: { flex: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  panel: { padding: 16, gap: 12 },
  content: { padding: 16, gap: 12 },
  title: { fontSize: 22, fontWeight: '700' },
  status: { fontSize: 18, fontWeight: '700' },
  label: { fontSize: 16, fontWeight: '600' },
  body: { fontSize: 16 },
  hint: { fontSize: 14 },
  gap: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH_TARGET },
});
