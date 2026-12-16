import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';

import { TOUCH_MIN } from '@/features/trail/ui';
import { usePreferences } from '@/providers/preferences';

/** A labelled text field; the counter is read out too, so the limit is never colour only. */
export function Field({
  label,
  value,
  onChange,
  multiline = false,
  max,
  counter,
  placeholder,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  multiline?: boolean;
  max?: number;
  counter?: string;
  placeholder?: string;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        multiline={multiline}
        maxLength={max === undefined ? undefined : max + 50}
        placeholder={placeholder}
        placeholderTextColor={palette['text-muted']}
        style={[
          styles.input,
          multiline && styles.multiline,
          { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface },
        ]}
      />
      {counter ? <Text style={[styles.counter, { color: palette['text-muted'] }]}>{counter}</Text> : null}
    </View>
  );
}

/** A choice button with a mark besides its colour (✓), for radios and checkboxes alike. */
export function Choice({
  label,
  selected,
  role,
  onPress,
}: {
  label: string;
  selected: boolean;
  role: 'radio' | 'checkbox';
  onPress(): void;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[
        styles.choice,
        {
          borderColor: palette.brand,
          backgroundColor: selected ? palette.brand : palette.surface,
        },
      ]}
    >
      <Text style={[styles.choiceText, { color: selected ? palette['on-brand'] : palette.text }]}>
        {selected ? '✓ ' : ''}
        {label}
      </Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  field: { gap: 4 },
  label: { fontSize: 16, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 16, minHeight: TOUCH_MIN },
  multiline: { minHeight: 110, textAlignVertical: 'top' },
  counter: { fontSize: 13 },
  choice: {
    minHeight: TOUCH_MIN,
    minWidth: TOUCH_MIN,
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceText: { fontSize: 15, fontWeight: '600' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
