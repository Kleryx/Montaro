import type { ReactNode } from 'react';
import { type StyleProp, StyleSheet, type TextProps, type TextStyle, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { Text } from '@/components/ui/Text';

/**
 * The status marks the app used to write as characters (⚠ ✓ ✗ ⓘ ⛔ ↻ ● ⏸ ✕), drawn as icons in the
 * web's style: 24 px grid, 2 px stroke, round ends (#1354). The mark keeps a message readable
 * without colour; the character is the key, so callers did not have to change their meaning.
 */
export type StatusGlyph =
  | '⚠'
  | '✓'
  | '✗'
  | 'ⓘ'
  | 'ℹ'
  | '⛔'
  | '↻'
  | '●'
  | '○'
  | '⏸'
  | '✕'
  | '!'
  | '↓'
  | '…';

const SHAPES = (color: string): Record<StatusGlyph, ReactNode> => ({
  '⚠': (
    <>
      <Path d="M12 3 2 20h20z" />
      <Path d="M12 10v4M12 17h.01" />
    </>
  ),
  '!': (
    <>
      <Path d="M12 3 2 20h20z" />
      <Path d="M12 10v4M12 17h.01" />
    </>
  ),
  '✓': <Path d="m5 12 5 5 9-10" />,
  '✗': <Path d="M6 6l12 12M18 6 6 18" />,
  '✕': <Path d="M6 6l12 12M18 6 6 18" />,
  'ⓘ': (
    <>
      <Circle cx="12" cy="12" r="9" />
      <Path d="M12 11v5M12 8h.01" />
    </>
  ),
  'ℹ': (
    <>
      <Circle cx="12" cy="12" r="9" />
      <Path d="M12 11v5M12 8h.01" />
    </>
  ),
  '⛔': (
    <>
      <Path d="M8 3h8l5 5v8l-5 5H8l-5-5V8z" />
      <Path d="M8 12h8" />
    </>
  ),
  '↻': <Path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />,
  '●': <Circle cx="12" cy="12" r="6" fill={color} />,
  '○': <Circle cx="12" cy="12" r="7" />,
  '↓': <Path d="M12 4v12M6 11l6 6 6-6M5 20h14" />,
  '…': <Path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth={3} />,
  '⏸': (
    <>
      <Rect x="6" y="5" width="4" height="14" rx="1" fill={color} />
      <Rect x="14" y="5" width="4" height="14" rx="1" fill={color} />
    </>
  ),
});

export function StatusIcon({
  glyph,
  color,
  size = 18,
}: {
  glyph: StatusGlyph;
  color: string;
  size?: number;
}): ReactNode {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
    >
      {SHAPES(color)[glyph]}
    </Svg>
  );
}

/** A line of text that starts with a status icon, in the text's colour; the text wraps beside it. */
export function IconText({
  glyph,
  style,
  children,
  ...rest
}: TextProps & { glyph: StatusGlyph; style?: StyleProp<TextStyle> }): ReactNode {
  const flat = StyleSheet.flatten(style) ?? {};
  const color = typeof flat.color === 'string' ? flat.color : '#000';
  const size = Math.round((flat.fontSize ?? 15) * 1.15);
  return (
    <View style={[styles.row, flat.flex ? { flex: flat.flex } : null]}>
      <View style={[styles.icon, { height: Math.round((flat.fontSize ?? 15) * 1.4) }]}>
        <StatusIcon glyph={glyph} color={color} size={size} />
      </View>
      <Text {...rest} style={[style, styles.text]}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  icon: { justifyContent: 'center' },
  text: { flexShrink: 1 },
});
