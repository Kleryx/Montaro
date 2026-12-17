import { radii } from '@montaro/tokens';
import type { ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText, type StatusGlyph } from '@/components/ui/StatusIcon';

import { usePreferences } from '@/providers/preferences';

export const TOUCH_MIN = 48;

/** A titled block of the trail page. */
export function Section({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={styles.section}>
      {title ? (
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: palette.text }]}>
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

/** A message with a glyph and text, so its meaning never rests on colour alone. */
export function Notice({
  children,
  glyph = '⚠',
  alert = false,
}: {
  children: ReactNode;
  glyph?: StatusGlyph;
  alert?: boolean;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <View
      accessible
      accessibilityRole={alert ? 'alert' : undefined}
      style={[styles.notice, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      <IconText glyph={glyph} style={[styles.noticeText, { color: palette.text }]}>
        {children}
      </IconText>
    </View>
  );
}

/** A text button with a touch target of at least 48 dp. */
export function ActionButton({
  label,
  onPress,
  primary = false,
  disabled = false,
  pressed,
  hint,
  icon,
}: {
  label: string;
  onPress(): void;
  primary?: boolean;
  disabled?: boolean;
  pressed?: boolean;
  hint?: string;
  /** An icon before the label, drawn in the label's colour (#1483). */
  icon?: (color: string) => ReactNode;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={pressed === undefined ? { disabled } : { disabled, selected: pressed }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        {
          backgroundColor: primary ? palette.brand : pressed ? palette['surface-muted'] : palette.surface,
          // Secondary buttons get a quiet border, so only the main action stands out (#1354).
          borderColor: primary ? palette.brand : palette.border,
        },
        disabled && styles.disabled,
      ]}
    >
      <View style={styles.buttonInner}>
        {icon ? icon(primary ? palette['on-brand'] : palette.text) : null}
        <Text style={[styles.buttonLabel, { color: primary ? palette['on-brand'] : palette.text }]}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

/** An underlined link that opens in the browser; only `https` addresses are opened. */
export function ExternalLink({ label, url }: { label: string; url: string }): ReactNode {
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={() => void Linking.openURL(url).catch(() => undefined)}
      style={styles.link}
    >
      <Text style={[styles.linkLabel, { color: palette.text }]}>{label}</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  section: { gap: 8 },
  sectionTitle: { fontSize: 20, fontWeight: '700' },
  notice: { borderWidth: 1, borderRadius: radii.card, padding: 12 },
  noticeText: { fontSize: 15, lineHeight: 21 },
  button: {
    minHeight: TOUCH_MIN,
    minWidth: TOUCH_MIN,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  buttonLabel: { fontSize: 16, fontWeight: '600' },
  disabled: { opacity: 0.6 },
  link: { minHeight: TOUCH_MIN, justifyContent: 'center', alignSelf: 'flex-start' },
  linkLabel: { fontSize: 16, textDecorationLine: 'underline' },
});
