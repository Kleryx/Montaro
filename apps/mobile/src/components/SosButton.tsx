import { TOUCH_TARGET } from '@montaro/tokens';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

export const SOS_SIZE = 64;
export const TAB_BAR_HEIGHT = 56;

/** Round SOS button, bottom-left above the tab bar; opens the emergency screen. */
export function SosButton(): ReactNode {
  const t = useTranslations('mobile-common');
  const router = useRouter();
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('sos.a11y')}
      onPress={() => router.push('/emergency')}
      style={[
        styles.button,
        { backgroundColor: palette['critical-strong'], borderColor: palette['on-critical-strong'] },
      ]}
    >
      <Text style={[styles.label, { color: palette['on-critical-strong'] }]}>{t('sos.label')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    left: 16,
    bottom: TAB_BAR_HEIGHT + 16,
    width: SOS_SIZE,
    height: SOS_SIZE,
    minWidth: TOUCH_TARGET,
    minHeight: TOUCH_TARGET,
    borderRadius: SOS_SIZE / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 18, fontWeight: '800' },
});
