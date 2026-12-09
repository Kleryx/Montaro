import { THEME_COOKIE, type ThemePreference } from '@montaro/tokens';

export const THEME_PREFERENCES: ThemePreference[] = ['light', 'dark', 'sun', 'system'];
// Light by default: the app is used outdoors, in daylight (#604).
export const DEFAULT_THEME: ThemePreference = 'light';

export function parseTheme(value: string | undefined): ThemePreference {
  return THEME_PREFERENCES.find((theme) => theme === value) ?? DEFAULT_THEME;
}

/** Saves the choice for a year and applies it immediately (the server applies it on next load). */
export function applyTheme(theme: ThemePreference): void {
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.dataset.theme = theme;
}

export { THEME_COOKIE };
