import { TOUCH_TARGET } from '@montaro/tokens';
import type { ReactNode } from 'react';
import { Linking, Pressable, StyleSheet } from 'react-native';
import { Text } from '@/components/ui/Text';

import { usePreferences } from '@/providers/preferences';

/** The call buttons are at least this tall (px), larger than the 44 px minimum. */
export const CALL_BUTTON_HEIGHT = 72;

export function CallButton({
  label,
  number,
  tel,
  onError,
}: {
  label: string;
  /** Number as shown to the user. */
  number: string;
  /** `tel:` link opened by the button. */
  tel: string;
  onError(): void;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${number}`}
      onPress={() => {
        Linking.openURL(tel).catch(onError);
      }}
      style={[
        styles.button,
        { backgroundColor: palette['critical-strong'], borderColor: palette['on-critical-strong'] },
      ]}
    >
      <Text style={[styles.label, { color: palette['on-critical-strong'] }]}>{label}</Text>
      <Text style={[styles.number, { color: palette['on-critical-strong'] }]}>{number}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: CALL_BUTTON_HEIGHT,
    minWidth: TOUCH_TARGET,
    borderRadius: 16,
    borderWidth: 2,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 22, fontWeight: '800' },
  number: { fontSize: 16, fontWeight: '600' },
});
