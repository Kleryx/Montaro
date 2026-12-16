import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import * as Linking from 'expo-linking';
import { useTranslations } from 'use-intl';

import { Notice, webUrl } from '@/features/auth';
import { usePreferences } from '@/providers/preferences';

import type { HealthErrorCode } from '../health-apple';
import { openHealthConnectInstall } from './healthconnect';
import { getHealthConnect, useHealthConnectResult } from './runtime';

const ERROR_KEYS: Record<HealthErrorCode, string> = {
  unavailable: 'healthConnect.errors.unavailable',
  permission_denied: 'healthConnect.errors.permissionDenied',
  write_failed: 'healthConnect.errors.writeFailed',
  no_data: 'healthConnect.errors.noData',
};

/**
 * The "Save activities in Health Connect" switch of the profile (Android only, off by default).
 * Turning it on asks only write permissions; it also shows why they are asked (the rationale
 * Health Connect requires) with the privacy policy link. Without Health Connect, an install link.
 */
export function HealthConnectSection(): ReactNode {
  const t = useTranslations('mobile-health');
  const { palette, locale } = usePreferences();
  const service = getHealthConnect();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<HealthErrorCode | null>(null);
  const [linkFailed, setLinkFailed] = useState(false);
  const result = useHealthConnectResult();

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

  if (Platform.OS !== 'android') return null;

  async function onChange(next: boolean): Promise<void> {
    setBusy(true);
    setError(null);
    setLinkFailed(false);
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

  async function open(action: () => Promise<void>): Promise<void> {
    setLinkFailed(false);
    try {
      await action();
    } catch {
      setLinkFailed(true);
    }
  }

  const failure = result && result.status === 'error' ? result.code : null;
  const shown = error ?? failure;
  const label = t('healthConnect.toggle.label');
  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>
        {t('healthConnect.title')}
      </Text>
      <View style={styles.row}>
        <Text style={[styles.flex, { color: palette.text, fontSize: 16 }]}>{label}</Text>
        <Switch
          accessibilityLabel={label}
          accessibilityHint={t('healthConnect.toggle.hint')}
          value={enabled}
          disabled={busy}
          onValueChange={(next) => void onChange(next)}
          trackColor={{ true: palette.brand, false: palette['border-strong'] }}
          style={styles.switch}
        />
      </View>
      <Text style={{ color: palette.text, fontSize: 14 }}>{t('healthConnect.description')}</Text>
      <Text style={{ color: palette.text, fontSize: 14 }}>{t('healthConnect.rationale')}</Text>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={t('healthConnect.privacyLink')}
        onPress={() => void open(() => Linking.openURL(webUrl('/legal/privacy', locale)))}
        style={styles.link}
      >
        <Text style={[styles.linkText, { color: palette.text }]}>
          {t('healthConnect.privacyLink')}
        </Text>
      </Pressable>
      {shown ? <Notice tone="error">{t(ERROR_KEYS[shown])}</Notice> : null}
      {shown === 'unavailable' ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t('healthConnect.installLink')}
          onPress={() => void open(openHealthConnectInstall)}
          style={styles.link}
        >
          <Text style={[styles.linkText, { color: palette.text }]}>
            {t('healthConnect.installLink')}
          </Text>
        </Pressable>
      ) : null}
      {linkFailed ? <Notice tone="error">{t('healthConnect.errors.linkFailed')}</Notice> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  heading: { fontSize: 18, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  switch: { minWidth: 44, minHeight: 44 },
  flex: { flex: 1 },
  link: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  linkText: { fontSize: 14, textDecorationLine: 'underline' },
});
