import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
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
const INK = '#101915';
const PAPER = '#FFFFFF';

/**
 * The painted plate, drawn like the web's `MarkingBadge` (#1354) on a 32×32 grid: stripe and cross
 * fill a white square edge to edge; the dot sits in a white circle and the triangle in a white
 * triangle, each outlined in black.
 */
export function MarkingPlate({
  shape,
  fill,
  size = SIZE,
}: {
  shape: string;
  fill: string;
  size?: number;
}): ReactNode {
  const square = <Rect x="1" y="1" width="30" height="30" fill="none" stroke={INK} strokeWidth={1.2} />;
  let body: ReactNode;
  switch (shape) {
    case 'stripe':
      body = (
        <>
          <Rect x="1" y="1" width="30" height="30" fill={PAPER} />
          <Rect x="11" y="1" width="10" height="30" fill={fill} />
          {square}
        </>
      );
      break;
    case 'cross':
      body = (
        <>
          <Rect x="1" y="1" width="30" height="30" fill={PAPER} />
          <Path d="M11 1h10v10h10v10H21v10H11V21H1V11h10z" fill={fill} />
          {square}
        </>
      );
      break;
    case 'triangle':
      body = (
        <>
          <Path d="M16 2.5 30.5 28.5H1.5z" fill={PAPER} stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
          <Path d="M16 12 23.5 25H8.5z" fill={fill} />
        </>
      );
      break;
    case 'dot':
      body = (
        <>
          <Circle cx="16" cy="16" r="14.5" fill={PAPER} stroke={INK} strokeWidth={1.2} />
          <Circle cx="16" cy="16" r="8" fill={fill} />
        </>
      );
      break;
    case 'color':
      // Only the colour (the filters): a round drop of paint, so it is not taken for a shape.
      body = <Circle cx="16" cy="16" r="13" fill={fill} stroke={INK} strokeWidth={1.2} />;
      break;
    default:
      body = (
        <>
          <Rect x="1" y="1" width="30" height="30" rx="6" fill={PAPER} stroke={INK} strokeWidth={1.2} />
          <Circle cx="16" cy="16" r="9.6" fill={fill} />
          <Path
            d="M12.9 13.7a3.2 3.2 0 1 1 4.8 2.8c-1 .6-1.7 1.2-1.7 2.2"
            stroke={PAPER}
            strokeWidth={2.4}
            strokeLinecap="round"
            fill="none"
          />
          <Circle cx="16" cy="22" r="1.4" fill={PAPER} />
        </>
      );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      {body}
    </Svg>
  );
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
      <View importantForAccessibility="no-hide-descendants">
        <MarkingPlate shape={shape} fill={fill} />
      </View>
      <Text style={[styles.label, { color: textColor }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { fontSize: 16, flexShrink: 1 },
});
