import { radii } from '@montaro/tokens';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type TextInputProps } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';

import { usePreferences } from '@/providers/preferences';
import { IconText } from '@/components/ui/StatusIcon';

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
  // As on the web (packages/ui Button): primary is lime with dark text, secondary an outline in
  // the brand colour, danger a solid red.
  const color =
    variant === 'primary'
      ? palette['on-accent']
      : variant === 'danger'
        ? palette['on-critical-strong']
        : palette.brand;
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
              backgroundColor:
                variant === 'primary'
                  ? palette.accent
                  : variant === 'danger'
                    ? palette['critical-strong']
                    : 'transparent',
              borderColor:
                variant === 'primary'
                  ? palette.accent
                  : variant === 'danger'
                    ? palette['critical-strong']
                    : palette.brand,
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
        <IconText glyph="⚠" style={{ color: palette['critical-text'] }}>
          {error}
        </IconText>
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
      <IconText glyph={tone === 'error' ? '⚠' : 'ℹ'} style={{ color }}>
        {children}
      </IconText>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
    // The web's controls (#640): 12 px corners (`radii.control`), 1.5 px outline.
    borderRadius: radii.control,
    borderWidth: 1.5,
  },
  link: { borderWidth: 0, alignItems: 'flex-start', paddingHorizontal: 0, minHeight: 44 },
  disabled: { opacity: 0.5 },
  label: { fontSize: 16, fontWeight: '600' },
  field: { gap: 4 },
  fieldLabel: { fontSize: 15, fontWeight: '600' },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  notice: { borderWidth: 1, borderRadius: radii.card, padding: 12 },
});
