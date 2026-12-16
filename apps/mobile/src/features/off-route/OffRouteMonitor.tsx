import { TOUCH_TARGET } from '@montaro/tokens';
import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Vibration, View } from 'react-native';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { locationService } from '../location';
import type { Route } from '../navigation/geometry';
import { usePreferences } from '@/providers/preferences';

import {
  evaluateOffRoute,
  evaluateOffset,
  INITIAL_OFF_ROUTE_STATE,
  THRESHOLDS_M,
  type NearestPoint,
  type OffRouteEffect,
  type OffRouteState,
  type ThresholdM,
} from './evaluateOffRoute';
import {
  DEFAULT_OFF_ROUTE_PREFS,
  loadOffRoutePrefs,
  saveOffRoutePrefs,
  type OffRoutePrefs,
} from './settings';

export interface OffRouteMonitorProps {
  /** Distance from the position to the route in metres; `null` before the first position. */
  offsetM: number | null;
  /** Distance along the route in metres; `null` before the first position. */
  alongM: number | null;
  /**
   * The route, when the screen passes it: the band then shows the direction of the nearest point.
   * Without it the distance still comes from `offsetM`, and the direction is shown as unknown.
   */
  route?: Route | null;
}

/** Short, long, short (Android pattern: pause, vibrate, pause, ...). */
const WARN_PATTERN = [0, 150, 100, 500, 100, 150];
const CONFIRM_MS = 100;
/** A position older than this is not used when the distance comes from `offsetM`. */
const FRESH_MS = 15_000;

const CARDINALS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
function cardinalOf(bearingDeg: number): (typeof CARDINALS)[number] {
  return CARDINALS[Math.round(bearingDeg / 45) % 8] ?? 'n';
}

interface View_ {
  active: boolean;
  distanceM: number | null;
  nearest: NearestPoint | null;
}

const HIDDEN: View_ = { active: false, distanceM: null, nearest: null };

/** Warns when the user leaves the route. Works without a connection and can be turned off here. */
export function OffRouteMonitor({ offsetM, alongM, route = null }: OffRouteMonitorProps): ReactNode {
  void alongM;
  const t = useTranslations('mobile-off-route');
  const { palette } = usePreferences();
  const [prefs, setPrefs] = useState<OffRoutePrefs>(DEFAULT_OFF_ROUTE_PREFS);
  const [view, setView] = useState<View_>(HIDDEN);
  const [notifyFailed, setNotifyFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const stateRef = useRef<OffRouteState>(INITIAL_OFF_ROUTE_STATE);
  const prefsRef = useRef(prefs);
  const offsetRef = useRef(offsetM);
  const routeRef = useRef(route);
  const tRef = useRef(t);
  prefsRef.current = prefs;
  offsetRef.current = offsetM;
  routeRef.current = route;
  tRef.current = t;
  const [tick, setTick] = useState(0);
  const lastSample = useRef<{ lon: number; lat: number; accuracy: number | null; t: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadOffRoutePrefs().then((loaded) => {
      if (!cancelled) setPrefs(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const perform = useCallback(async (effect: OffRouteEffect): Promise<void> => {
    if (effect.kind === 'recovered') {
      Vibration.vibrate(CONFIRM_MS);
      return;
    }
    Vibration.vibrate(WARN_PATTERN);
    try {
      const permission = await Notifications.getPermissionsAsync();
      if (!permission.granted) return;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: tRef.current('notification.title'),
          body: tRef.current('notification.body', { d: effect.distanceM }),
        },
        trigger: null,
      });
      setNotifyFailed(false);
    } catch {
      setNotifyFailed(true);
    }
  }, []);

  // Every position received while navigating drives one evaluation.
  useEffect(() => {
    return locationService.subscribe((samples) => {
      const last = samples[samples.length - 1];
      if (last === undefined) return;
      lastSample.current = { lon: last.lon, lat: last.lat, accuracy: last.accuracy, t: last.t };
      setTick((n) => n + 1);
    });
  }, []);

  useEffect(() => {
    const sample = lastSample.current;
    if (!prefs.enabled) {
      stateRef.current = INITIAL_OFF_ROUTE_STATE;
      setView((current) => (current.active ? HIDDEN : current));
      return;
    }
    if (sample === null) return;
    const settings = { thresholdM: prefs.thresholdM };
    const currentRoute = routeRef.current;
    let result: { state: OffRouteState; effect: OffRouteEffect | null; distanceM: number | null; nearest: NearestPoint | null };
    if (currentRoute !== null) {
      result = evaluateOffRoute(stateRef.current, sample, currentRoute, settings);
    } else {
      const offset = offsetRef.current;
      if (offset === null || Date.now() - sample.t > FRESH_MS) return;
      const evaluated = evaluateOffset(
        stateRef.current,
        { distanceM: offset, accuracy: sample.accuracy, t: sample.t },
        settings,
      );
      result = {
        state: evaluated.state,
        effect: evaluated.effect,
        distanceM: evaluated.ignored ? null : offset,
        nearest: null,
      };
    }
    stateRef.current = result.state;
    if (result.distanceM !== null) {
      setView(
        result.state.active
          ? { active: true, distanceM: result.distanceM, nearest: result.nearest }
          : HIDDEN,
      );
    }
    if (result.effect !== null) void perform(result.effect);
  }, [tick, prefs.enabled, prefs.thresholdM, perform]);

  const update = (patch: Partial<OffRoutePrefs>): void => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    setSaveFailed(false);
    saveOffRoutePrefs(next).catch(() => setSaveFailed(true));
  };

  const textColor = { color: palette.text };
  const mutedColor = { color: palette['text-muted'] };
  const distance = view.distanceM === null ? null : Math.round(view.distanceM);
  const cardinal = view.nearest === null ? null : cardinalOf(view.nearest.bearingDeg);
  const directionText = cardinal === null ? t('band.directionUnknown') : t(`band.direction.${cardinal}`);

  return (
    <View style={styles.wrap}>
      {prefs.enabled && view.active && distance !== null ? (
        <View
          accessible
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          accessibilityLabel={t('band.a11y', { d: distance, direction: directionText })}
          style={[styles.band, { borderColor: palette['critical-text'], backgroundColor: palette.surface }]}
        >
          <Text
            accessibilityElementsHidden
            importantForAccessibility="no"
            style={[
              styles.arrow,
              { color: palette['critical-text'] },
              view.nearest !== null ? { transform: [{ rotate: `${view.nearest.bearingDeg}deg` }] } : null,
            ]}
          >
            {view.nearest !== null ? '↑' : '?'}
          </Text>
          <View style={styles.bandText}>
            <Text style={[styles.bandTitle, { color: palette['critical-text'] }]}>
              {'! '}
              {t('band.title', { d: distance })}
            </Text>
            <Text style={[styles.body, textColor]}>{t('band.nearest', { d: distance, direction: directionText })}</Text>
            {view.nearest !== null ? <Text style={[styles.hint, mutedColor]}>{t('band.northHint')}</Text> : null}
          </View>
        </View>
      ) : null}

      <View style={styles.row}>
        <Text style={[styles.label, textColor]}>
          {t('settings.enabled')}
        </Text>
        <Switch
          value={prefs.enabled}
          onValueChange={(enabled) => update({ enabled })}
          accessibilityLabel={t('settings.enabled')}
          accessibilityHint={t('settings.enabledHint')}
          style={styles.switch}
        />
      </View>

      {prefs.enabled ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={t('settings.threshold')}>
          <Text style={[styles.hint, mutedColor]}>{t('settings.threshold')}</Text>
          <View style={styles.row}>
            {THRESHOLDS_M.map((value: ThresholdM) => {
              const selected = prefs.thresholdM === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={t('settings.thresholdOption', { d: value })}
                  onPress={() => update({ thresholdM: value })}
                  style={[
                    styles.chip,
                    {
                      borderColor: palette['border-strong'],
                      backgroundColor: selected ? palette['surface-muted'] : palette.bg,
                      borderWidth: selected ? 3 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.chipText, textColor]}>
                    {selected ? '✓ ' : ''}
                    {t('settings.thresholdValue', { d: value })}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : (
        <Text style={[styles.hint, mutedColor]}>{t('settings.off')}</Text>
      )}

      {saveFailed ? (
        <Text accessibilityRole="alert" style={[styles.hint, { color: palette['critical-text'] }]}>
          {t('errors.saveFailed')}
        </Text>
      ) : null}
      {notifyFailed ? (
        <Text accessibilityRole="alert" style={[styles.hint, { color: palette['critical-text'] }]}>
          {t('errors.notificationFailed')}
        </Text>
      ) : null}
      <Text style={[styles.hint, mutedColor]}>{t('disclaimer')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  band: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 3, borderRadius: 12, padding: 12 },
  arrow: { fontSize: 36, fontWeight: '700', width: 44, textAlign: 'center' },
  bandText: { flex: 1, gap: 2 },
  bandTitle: { fontSize: 18, fontWeight: '700' },
  body: { fontSize: 16 },
  hint: { fontSize: 14 },
  label: { fontSize: 16, flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: TOUCH_TARGET },
  switch: { minHeight: TOUCH_TARGET, minWidth: TOUCH_TARGET },
  chip: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontSize: 16, fontWeight: '600' },
});
