import { THEME_COOKIE } from '@montaro/tokens';

/** The two themes a person can pick on the web (#1290): no more „Soare” and „Sistem”. */
export type Theme = 'light' | 'dark';
/**
 * What `data-theme` on `<html>` can hold: one of the two themes, or `system` on a first visit (no
 * cookie yet), when the CSS follows `prefers-color-scheme` until the choice is saved.
 */
export type PageTheme = Theme | 'system';

export const THEME_PREFERENCES: Theme[] = ['light', 'dark'];
const DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * The theme saved in the cookie. A missing or unknown cookie and the old `system` give `system`
 * (resolved on the page, once); the old `sun` becomes `light`.
 */
export function parseTheme(value: string | undefined): PageTheme {
  if (value === 'light' || value === 'dark') return value;
  if (value === 'sun') return 'light';
  return 'system';
}

/** The device's choice, for a first visit. */
export function systemTheme(): Theme {
  return typeof window !== 'undefined' && window.matchMedia?.(DARK_QUERY).matches
    ? 'dark'
    : 'light';
}

function resolve(theme: PageTheme): Theme {
  return theme === 'system' ? systemTheme() : theme;
}

/** For the server snapshot of a menu: `system` shows as light until the page has resolved it. */
export function serverTheme(theme: PageTheme): Theme {
  return theme === 'system' ? 'light' : theme;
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
export function currentTheme(): Theme {
  return resolve(parseTheme(document.documentElement.dataset.theme));
}

/** Saves the choice for a year and applies it immediately (the server applies it on next load). */
export function applyTheme(theme: Theme): void {
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.dataset.theme = theme;
  for (const listener of listeners) listener();
}

/**
 * Runs in `<head>` before the first paint: without a saved light/dark choice (first visit, or an
 * old `sun`/`system` cookie), it picks the device's theme once and saves it. The `system` CSS
 * already shows that theme, so nothing flashes.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([^;]*)/);var v=m&&m[1];if(v==='light'||v==='dark')return;var t=v==='sun'?'light':(window.matchMedia&&window.matchMedia('${DARK_QUERY}').matches?'dark':'light');document.cookie='${THEME_COOKIE}='+t+'; path=/; max-age=31536000; samesite=lax';document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;

export { THEME_COOKIE };
