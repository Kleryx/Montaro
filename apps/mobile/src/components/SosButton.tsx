import { TOUCH_TARGET } from '@montaro/tokens';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

export const SOS_SIZE = 64;
export const TAB_BAR_HEIGHT = 56;

/**
 * The SOS button of the Safety section in Profile: it opens the emergency screen, two taps from
 * anywhere (the Profile tab, then this). It used to float over every screen, where it was pressed
 * by mistake (#1315); the emergency screen itself calls nobody until a button there is pressed.
 */
export function SosButton({ onPress }: { onPress?: () => void } = {}): ReactNode {
  const t = useTranslations('mobile-common');
  const router = useRouter();
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('sos.a11y')}
      onPress={() => {
        onPress?.();
        router.push('/emergency');
      }}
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
    alignSelf: 'stretch',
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
