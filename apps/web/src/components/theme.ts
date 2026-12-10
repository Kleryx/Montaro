import { THEME_COOKIE, type ThemePreference } from '@montaro/tokens';

export const THEME_PREFERENCES: ThemePreference[] = ['light', 'dark', 'sun', 'system'];
// Light by default: the app is used outdoors, in daylight (#604).
export const DEFAULT_THEME: ThemePreference = 'light';

export function parseTheme(value: string | undefined): ThemePreference {
  return THEME_PREFERENCES.find((theme) => theme === value) ?? DEFAULT_THEME;
}

const listeners = new Set<() => void>();

/** Calls `listener` whenever `applyTheme` changes the theme; returns the unsubscribe function. */
export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The theme on the page now (`data-theme` on `<html>`). Menus read it when they open, so the
 * checked option follows the last choice instead of the theme the page was loaded with.
 */
export function currentTheme(): ThemePreference {
  return parseTheme(document.documentElement.dataset.theme);
}

/** Saves the choice for a year and applies it immediately (the server applies it on next load). */
export function applyTheme(theme: ThemePreference): void {
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.dataset.theme = theme;
  for (const listener of listeners) listener();
}

export { THEME_COOKIE };
