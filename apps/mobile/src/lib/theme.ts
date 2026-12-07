import { colors, type Palette, type ThemeName, type ThemePreference } from '@montaro/tokens';

/** `system` follows the device appearance: dark or light (never the bright-sun theme). */
export function resolveTheme(
  preference: ThemePreference,
  scheme: 'light' | 'dark' | null | undefined,
): ThemeName {
  if (preference !== 'system') return preference;
  return scheme === 'dark' ? 'dark' : 'light';
}

export function paletteFor(theme: ThemeName): Palette {
  return colors[theme];
}
