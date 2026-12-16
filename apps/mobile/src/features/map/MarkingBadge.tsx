import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';

/** Same colours as the web `MarkingBadge` (`@montaro/ui`). */
export const MARKING_FILL: Record<string, string> = {
  red: '#D7263D',
  blue: '#1E5BB8',
  yellow: '#E8B400',
  other: '#6B7A70',
  unknown: '#6B7A70',
};

const SIZE = 28;

function Symbol({ shape, fill }: { shape: string; fill: string }): ReactNode {
  switch (shape) {
    case 'stripe':
      return <View style={[styles.stripe, { backgroundColor: fill }]} />;
    case 'cross':
      return (
        <>
          <View style={[styles.crossH, { backgroundColor: fill }]} />
          <View style={[styles.crossV, { backgroundColor: fill }]} />
        </>
      );
    case 'triangle':
      return <View style={[styles.triangle, { borderBottomColor: fill }]} />;
    case 'dot':
      return <View style={[styles.dot, { backgroundColor: fill }]} />;
    default:
      return <Text style={[styles.unknown, { color: fill }]}>?</Text>;
  }
}

/**
 * A trail marking as painted in the mountains: a white square with the coloured symbol, always
 * followed by its text, so the colour is never the only signal.
 */
export function MarkingBadge({
  shape,
  color,
  label,
  textColor,
}: {
  shape: string;
  color: string;
  label: string;
  textColor: string;
}): ReactNode {
  const fill = MARKING_FILL[color] ?? MARKING_FILL.unknown ?? '#6B7A70';
  return (
    <View style={styles.row} accessible accessibilityLabel={label}>
      <View style={styles.square} importantForAccessibility="no-hide-descendants">
        <Symbol shape={shape} fill={fill} />
      </View>
      <Text style={[styles.label, { color: textColor }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  square: {
    width: SIZE,
    height: SIZE,
    backgroundColor: '#FFFFFF',
    borderColor: '#101915',
    borderWidth: 1,
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stripe: { width: 9, height: SIZE - 2 },
  crossH: { position: 'absolute', width: 18, height: 5 },
  crossV: { position: 'absolute', width: 5, height: 18 },
  triangle: {
    width: 0,
    height: 0,
    borderLeftWidth: 9,
    borderRightWidth: 9,
    borderBottomWidth: 16,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  dot: { width: 14, height: 14, borderRadius: 7 },
  unknown: { fontSize: 16, fontWeight: '700' },
  label: { fontSize: 16, flexShrink: 1 },
});
