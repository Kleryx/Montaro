import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { STATE_GLYPH } from './format';
import type { HistoryItem, SyncState } from './unify';

/** A button of at least 44x44. */
export function ActionButton({
  label,
  onPress,
  primary = false,
  danger = false,
  disabled = false,
  hint,
}: {
  label: string;
  onPress(): void;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  hint?: string;
}): ReactNode {
  const { palette } = usePreferences();
  const color = primary ? palette['on-brand'] : danger ? palette['critical-text'] : palette.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        {
          backgroundColor: primary ? palette.brand : palette.surface,
          borderColor: primary ? palette.brand : palette['border-strong'],
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <Text style={{ color, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

/** The sync state as an icon and a text, never colour alone. */
export function StateBadge({ state }: { state: SyncState }): ReactNode {
  const t = useTranslations('mobile-activities');
  const { palette } = usePreferences();
  return (
    <Text
      style={{
        color: state === 'error' ? palette['critical-text'] : palette.text,
        fontWeight: '600',
      }}
    >
      {STATE_GLYPH[state]} {t(`state.${state}`)}
    </Text>
  );
}

/** The reason of an error state, in words. */
export function errorText(t: ReturnType<typeof useTranslations>, item: HistoryItem): string | null {
  if (item.state !== 'error' || item.errorKind === null) return null;
  const base = t(`errors.${item.errorKind}`);
  return item.errorMessage ? `${base} ${item.errorMessage}` : base;
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
