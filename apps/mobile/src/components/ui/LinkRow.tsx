import { radii } from '@montaro/tokens';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Text } from '@/components/ui/Text';
import { usePreferences } from '@/providers/preferences';

/** A row in a list of places to go, as in the web's menus: icon, label, short hint, chevron. */
export function LinkRow({
  icon,
  label,
  hint,
  onPress,
}: {
  icon: (color: string) => ReactNode;
  label: string;
  hint?: string;
  onPress(): void;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? palette['surface-muted'] : palette.surface },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: palette['surface-muted'] }]}>
        {icon(palette.text)}
      </View>
      <View style={styles.text}>
        <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
        {hint ? <Text style={[styles.hint, { color: palette['text-muted'] }]}>{hint}</Text> : null}
      </View>
      <Svg
        width={18}
        height={18}
        viewBox="0 0 24 24"
        fill="none"
        stroke={palette['text-muted']}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <Path d="m9 6 6 6-6 6" />
      </Svg>
    </Pressable>
  );
}

/** A titled group of rows, on a card like the web's (`radii.card`, thin border). */
export function LinkGroup({ title, children }: { title?: string; children: ReactNode }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={styles.group}>
      {title ? (
        <Text
          accessibilityRole="header"
          style={[styles.groupTitle, { color: palette['text-muted'] }]}
        >
          {title}
        </Text>
      ) : null}
      <View
        style={[styles.card, { borderColor: palette.border, backgroundColor: palette.surface }]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 56,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 2 },
  label: { fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 13 },
  group: { gap: 8 },
  groupTitle: { fontSize: 14, fontWeight: '600', paddingHorizontal: 4 },
  card: { borderWidth: 1, borderRadius: radii.card, overflow: 'hidden' },
});
