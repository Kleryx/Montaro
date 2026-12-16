import { useEffect, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { Notice } from '@/features/auth';
import { usePreferences } from '@/providers/preferences';

import { getAppleHealth, useAppleHealthResult } from './runtime';
import type { HealthErrorCode } from './types';

const ERROR_KEYS: Record<HealthErrorCode, string> = {
  unavailable: 'errors.unavailable',
  permission_denied: 'errors.permissionDenied',
  write_failed: 'errors.writeFailed',
  no_data: 'errors.noData',
};

/**
 * The "Save activities in Apple Health" switch of the profile (iOS only, off by default).
 * Turning it on asks only the write permission; a refusal shows a message and keeps it off.
 */
export function AppleHealthSection(): ReactNode {
  const t = useTranslations('mobile-health');
  const { palette } = usePreferences();
  const service = getAppleHealth();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<HealthErrorCode | null>(null);
  const result = useAppleHealthResult();

  useEffect(() => {
    let active = true;
    service
      .isEnabled()
      .then((value) => active && setEnabled(value))
      .catch(() => active && setEnabled(false));
    return () => {
      active = false;
    };
  }, [service]);

  if (Platform.OS !== 'ios') return null;

  async function onChange(next: boolean): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      if (next) {
        const outcome = await service.enable();
        if (outcome.status === 'enabled') setEnabled(true);
        else {
          setEnabled(false);
          setError(outcome.code);
        }
      } else {
        await service.disable();
        setEnabled(false);
      }
    } catch {
      setEnabled(false);
      setError('write_failed');
    } finally {
      setBusy(false);
    }
  }

  const failure = result && result.status === 'error' ? result.code : null;
  const shown = error ?? failure;
  const label = t('toggle.label');
  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>
        {t('title')}
      </Text>
      <View style={styles.row}>
        <Text style={[styles.flex, { color: palette.text, fontSize: 16 }]}>{label}</Text>
        <Switch
          accessibilityLabel={label}
          accessibilityHint={t('toggle.hint')}
          value={enabled}
          disabled={busy}
          onValueChange={(next) => void onChange(next)}
          trackColor={{ true: palette.brand, false: palette['border-strong'] }}
          style={styles.switch}
        />
      </View>
      <Text style={{ color: palette.text, fontSize: 14 }}>{t('description')}</Text>
      {shown ? <Notice tone="error">{t(ERROR_KEYS[shown])}</Notice> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  heading: { fontSize: 18, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  switch: { minWidth: 44, minHeight: 44 },
  flex: { flex: 1 },
});
