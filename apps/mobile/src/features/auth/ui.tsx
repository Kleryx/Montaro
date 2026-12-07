import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { usePreferences } from '@/providers/preferences';

export function Button({
  label,
  onPress,
  disabled = false,
  variant = 'primary',
  hint,
}: {
  label: string;
  onPress(): void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'link' | 'danger';
  hint?: string;
}): ReactNode {
  const { palette } = usePreferences();
  const filled = variant === 'primary';
  const color =
    variant === 'primary'
      ? palette['on-brand']
      : variant === 'danger'
        ? palette['critical-text']
        : variant === 'link'
          ? palette.brand
          : palette.text;
  return (
    <Pressable
      accessibilityRole={variant === 'link' ? 'link' : 'button'}
      accessibilityState={{ disabled }}
      accessibilityHint={hint}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        variant === 'link'
          ? styles.link
          : {
              backgroundColor: filled ? palette.brand : palette.surface,
              borderColor: variant === 'danger' ? palette['critical-text'] : palette.brand,
            },
        disabled && styles.disabled,
      ]}
    >
      <Text
        style={[styles.label, { color }, variant === 'link' && { textDecorationLine: 'underline' }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Field({
  label,
  error,
  hint,
  ...input
}: TextInputProps & { label: string; error?: string | null; hint?: string }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: palette.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        placeholderTextColor={palette['text-muted']}
        style={[
          styles.input,
          {
            color: palette.text,
            backgroundColor: palette.surface,
            borderColor: error ? palette['critical-text'] : palette['border-strong'],
          },
        ]}
        {...input}
      />
      {hint && !error ? <Text style={{ color: palette['text-muted'] }}>{hint}</Text> : null}
      {error ? (
        <Text style={{ color: palette['critical-text'] }}>
          {'⚠ '}
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** A message announced by screen readers; the icon keeps it readable without colour. */
export function Notice({
  tone,
  children,
}: {
  tone: 'error' | 'info';
  children: string;
}): ReactNode {
  const { palette } = usePreferences();
  const color = tone === 'error' ? palette['critical-text'] : palette.text;
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : 'text'}
      accessibilityLiveRegion="polite"
      style={[styles.notice, { borderColor: color, backgroundColor: palette.surface }]}
    >
      <Text style={{ color }}>
        {tone === 'error' ? '⚠ ' : 'ℹ '}
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    minWidth: 44,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 2,
  },
  link: { borderWidth: 0, alignItems: 'flex-start', paddingHorizontal: 0, minHeight: 44 },
  disabled: { opacity: 0.6 },
  label: { fontSize: 16, fontWeight: '600' },
  field: { gap: 4 },
  fieldLabel: { fontSize: 15, fontWeight: '600' },
  input: { minHeight: 48, borderWidth: 2, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  notice: { borderWidth: 2, borderRadius: 10, padding: 12 },
});
