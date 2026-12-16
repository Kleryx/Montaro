import { TOUCH_TARGET } from '@montaro/tokens';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';
import { useFormatter, useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { locationService } from '../location';
import { getRecorder } from '../recording';
import { Button } from '../recording/ui';
import { predictBattery } from './predictBattery';
import { setBatterySaverActive, useBatterySaver } from './saver';
import { useBatteryLevel } from './useBatteryLevel';

export interface BatteryStatusProps {
  /** Estimated arrival (epoch ms); `null` or missing when unknown: the estimate is then not shown. */
  etaMs?: number | null;
}

/** Battery level, saver suggestion, arrival warning and the saver badge, shown while navigating. */
export function BatteryStatus({ etaMs = null }: BatteryStatusProps): ReactNode {
  const t = useTranslations('mobile-battery');
  const nav = useTranslations('mobile-navigation');
  const format = useFormatter();
  const { palette, preferences, update } = usePreferences();
  const saver = useBatterySaver();
  const reading = useBatteryLevel();
  const [error, setError] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const previousTheme = useRef<typeof preferences.theme | null>(null);

  // `now` moves with each new sample, so the minutes to arrival follow the same clock as the level.
  const lastSampleAt = reading.samples[reading.samples.length - 1]?.at ?? null;
  useEffect(() => {
    if (lastSampleAt !== null) setNow(lastSampleAt);
  }, [lastSampleAt]);

  const etaMinutes = etaMs === null ? null : Math.max(0, (etaMs - now) / 60_000);
  const prediction = useMemo(
    () => (reading.charging ? predictBattery([], null) : predictBattery(reading.samples, etaMinutes)),
    [reading.samples, reading.charging, etaMinutes],
  );

  // Dark map theme while the saver is on; the earlier choice comes back when it ends.
  const { theme } = preferences;
  useEffect(() => {
    if (saver && previousTheme.current === null) {
      previousTheme.current = theme;
      if (theme !== 'dark') update({ theme: 'dark' });
    } else if (!saver && previousTheme.current !== null) {
      update({ theme: previousTheme.current });
      previousTheme.current = null;
    }
  }, [saver, theme, update]);

  const activate = async (): Promise<void> => {
    setError(false);
    try {
      const notification = { title: nav('notification.title'), body: nav('notification.body') };
      await setBatterySaverActive(true);
      // The recorder keeps the profile for the recording; the location service restarts if it runs.
      await getRecorder().setProfile('battery_saver', notification);
      if (await locationService.isRunning()) await locationService.start('battery_saver', notification);
    } catch {
      setError(true);
    }
  };

  const deactivate = async (): Promise<void> => {
    setError(false);
    try {
      const notification = { title: nav('notification.title'), body: nav('notification.body') };
      await setBatterySaverActive(false);
      await getRecorder().setProfile('normal', notification);
      if (await locationService.isRunning()) await locationService.start('normal', notification);
    } catch {
      setError(true);
    }
  };

  const level = prediction.currentLevel;
  const levelText =
    level === null || reading.failed
      ? t('level.unknown')
      : t('level.value', { percent: format.number(Math.round(level)) });
  const showWarning = !saver && !reading.charging && prediction.warn && prediction.levelAtArrival !== null;
  const showSuggestion = !saver && !reading.charging && !showWarning && prediction.suggestSaver;
  const textColor = { color: palette.text };
  const mutedColor = { color: palette['text-muted'] };

  return (
    <View style={styles.box}>
      <Text accessibilityLabel={t('level.a11y', { value: levelText })} style={[styles.body, textColor]}>
        {t('level.label')}: {levelText}
        {reading.charging ? ` ${t('level.charging')}` : ''}
      </Text>
      {reading.failed ? (
        <IconText glyph="⚠" accessibilityRole="alert" style={[styles.hint, { color: palette['critical-text'] }]}>
          {t('level.failed')}
        </IconText>
      ) : null}
      {saver ? (
        <View style={styles.row}>
          <View
            accessible
            accessibilityRole="text"
            accessibilityLabel={t('badge.a11y')}
            style={[styles.badge, { borderColor: palette['border-strong'], backgroundColor: palette.surface }]}
          >
            <Text style={[styles.badgeText, textColor]}>
              {'🔋 '}
              {t('badge.label')}
            </Text>
          </View>
          <Button label={t('actions.deactivate')} kind="secondary" onPress={() => void deactivate()} />
        </View>
      ) : null}
      {showWarning ? (
        <View style={styles.gap}>
          <IconText glyph="⚠" accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.status, textColor]}>
            {t('warning.text', { percent: prediction.levelAtArrival ?? 0 })}
          </IconText>
          <Button label={t('actions.activate')} onPress={() => void activate()} />
        </View>
      ) : null}
      {showSuggestion ? (
        <View style={styles.gap}>
          <Text accessibilityLiveRegion="polite" style={[styles.body, textColor]}>
            {t('suggestion.text', { percent: format.number(Math.round(level ?? 0)) })}
          </Text>
          <Button label={t('actions.activate')} onPress={() => void activate()} />
        </View>
      ) : null}
      {!saver && !reading.charging && !reading.failed && level !== null && prediction.levelAtArrival === null ? (
        <Text style={[styles.hint, mutedColor]}>{t('estimate.unknown')}</Text>
      ) : null}
      {error ? (
        <IconText glyph="⚠" accessibilityRole="alert" style={[styles.hint, { color: palette['critical-text'] }]}>
          {t('errors.saver_failed')}
        </IconText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  gap: { gap: 8 },
  body: { fontSize: 16 },
  status: { fontSize: 16, fontWeight: '700' },
  hint: { fontSize: 14 },
  badge: {
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 8,
  },
  badgeText: { fontSize: 14, fontWeight: '600' },
});
