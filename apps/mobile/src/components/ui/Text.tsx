import {
  Quicksand_400Regular,
  Quicksand_500Medium,
  Quicksand_600SemiBold,
  Quicksand_700Bold,
} from '@expo-google-fonts/quicksand';
import { forwardRef, type ReactNode } from 'react';
import {
  Text as NativeText,
  TextInput as NativeTextInput,
  StyleSheet,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from 'react-native';

/** The web's font (Quicksand, OFL), one file per weight: Android can't pick a weight by itself. */
export const FONTS = {
  Quicksand_400Regular,
  Quicksand_500Medium,
  Quicksand_600SemiBold,
  Quicksand_700Bold,
};

function familyFor(weight: TextStyle['fontWeight']): string {
  const w = typeof weight === 'number' ? weight : weight === 'bold' ? 700 : Number(weight) || 400;
  if (w >= 700) return 'Quicksand_700Bold';
  if (w >= 600) return 'Quicksand_600SemiBold';
  if (w >= 500) return 'Quicksand_500Medium';
  return 'Quicksand_400Regular';
}

/**
 * Sets Quicksand at the weight the style asks for. The weight itself is dropped: with a custom
 * font on Android, `fontWeight` would make the system fake a bold over the chosen file.
 */
function withFont(style: StyleProp<TextStyle>): StyleProp<TextStyle> {
  const flat = StyleSheet.flatten(style) ?? {};
  if (flat.fontFamily) return style;
  return [style, { fontFamily: familyFor(flat.fontWeight), fontWeight: 'normal' }];
}

/** `Text` from react-native, in the web's font. */
export const Text = forwardRef<NativeText, TextProps>(function Text(
  { style, ...props },
  ref,
): ReactNode {
  return <NativeText ref={ref} {...props} style={withFont(style)} />;
});

/** `TextInput` from react-native, in the web's font. */
export const TextInput = forwardRef<NativeTextInput, TextInputProps>(function TextInput(
  { style, ...props },
  ref,
): ReactNode {
  return <NativeTextInput ref={ref} {...props} style={withFont(style)} />;
});
