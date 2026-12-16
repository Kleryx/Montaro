import { TOUCH_TARGET } from '@montaro/tokens';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';

import { usePreferences } from '@/providers/preferences';

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled = false,
}: {
  label: string;
  onPress(): void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}): ReactNode {
  const { palette } = usePreferences();
  const colors =
    kind === 'primary'
      ? { bg: palette.brand, fg: palette['on-brand'], border: palette.brand }
      : kind === 'danger'
        ? { bg: palette.surface, fg: palette['critical-text'], border: palette['critical-text'] }
        : { bg: palette.surface, fg: palette.text, border: palette['border-strong'] };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        { backgroundColor: colors.bg, borderColor: colors.border, opacity: disabled ? 0.5 : 1 },
      ]}
    >
      <Text style={[styles.buttonText, { color: colors.fg }]}>{label}</Text>
    </Pressable>
  );
}

/** One choice out of several; the selected one is marked with a check, not only with colour. */
export function Choice({
  label,
  hint,
  selected,
  onPress,
}: {
  label: string;
  hint?: string;
  selected: boolean;
  onPress(): void;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      onPress={onPress}
      style={[
        styles.choice,
        {
          backgroundColor: selected ? palette.brand : palette.surface,
          borderColor: selected ? palette.brand : palette['border-strong'],
        },
      ]}
    >
      {selected ? (
        <IconText glyph="✓" style={{ color: selected ? palette['on-brand'] : palette.text, fontWeight: '600' }}>
          {label}
        </IconText>
      ) : (
        <Text style={{ color: selected ? palette['on-brand'] : palette.text, fontWeight: '600' }}>{label}</Text>
      )}
    </Pressable>
  );
}

export function Stat({ label, value }: { label: string; value: string }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={[styles.stat, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      <Text style={{ color: palette['text-muted'], fontSize: 13 }}>{label}</Text>
      <Text style={{ color: palette.text, fontSize: 22, fontWeight: '700' }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH_TARGET + 4,
    minWidth: TOUCH_TARGET,
    paddingHorizontal: 20,
    borderRadius: 26,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: 16, fontWeight: '700' },
  choice: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stat: {
    minWidth: '30%',
    flexGrow: 1,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 2,
  },
});
