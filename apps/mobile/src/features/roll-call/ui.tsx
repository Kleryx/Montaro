import { TOUCH_TARGET } from '@montaro/tokens';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconText, type StatusGlyph } from '@/components/ui/StatusIcon';
import { Text, TextInput } from '@/components/ui/Text';

import { usePreferences } from '@/providers/preferences';

/** Opens a screen of the group section by path (the typed-routes list is built at start-up). */
export function go(path: string): void {
  router.push(path as never);
}

export function Title({ children }: { children: string }): ReactNode {
  const { palette } = usePreferences();
  return (
    <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
      {children}
    </Text>
  );
}

export function Body({ children, muted = false }: { children: ReactNode; muted?: boolean }): ReactNode {
  const { palette } = usePreferences();
  return (
    <Text style={{ color: muted ? palette['text-muted'] : palette.text, fontSize: 16 }}>
      {children}
    </Text>
  );
}

/** A message with a text prefix so it never relies on colour alone. */
export function Notice({
  children,
  kind = 'info',
  prefix,
}: {
  children: string;
  kind?: 'info' | 'error';
  prefix: StatusGlyph;
}): ReactNode {
  const { palette } = usePreferences();
  const color = kind === 'error' ? palette['critical-text'] : palette.text;
  return (
    <View
      accessibilityRole={kind === 'error' ? 'alert' : undefined}
      style={[styles.notice, { borderColor: color, backgroundColor: palette.surface }]}
    >
      <IconText glyph={prefix} style={{ color, fontSize: 15, fontWeight: '600' }}>
        {children}
      </IconText>
    </View>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  multiline = false,
  maxLength,
  placeholder,
  autoCapitalize = 'sentences',
}: {
  label: string;
  value: string;
  onChangeText(value: string): void;
  multiline?: boolean;
  maxLength?: number;
  placeholder?: string;
  autoCapitalize?: 'none' | 'sentences';
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        accessibilityLabel={label}
        multiline={multiline}
        maxLength={maxLength}
        placeholder={placeholder}
        placeholderTextColor={palette['text-muted']}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        style={[
          styles.input,
          {
            color: palette.text,
            backgroundColor: palette.surface,
            borderColor: palette['border-strong'],
            minHeight: multiline ? 96 : TOUCH_TARGET,
            textAlignVertical: multiline ? 'top' : 'center',
          },
        ]}
      />
    </View>
  );
}

export const styles = StyleSheet.create({
  content: { padding: 16, gap: 14 },
  title: { fontSize: 22, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  notice: { borderWidth: 1, borderRadius: 10, padding: 12 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
});
