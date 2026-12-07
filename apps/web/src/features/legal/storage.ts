import { THEME_COOKIE } from '@montaro/tokens';

import { LOCALE_COOKIE } from '@/i18n/routing';

export interface StorageEntry {
  /** Cookie name or `localStorage` key (prefix). */
  name: string;
  kind: 'cookie' | 'local';
  /** Key under `legal.cookies.entries` (role) and `legal.cookies.durations`. */
  id: string;
  duration: 'session30d' | 'year' | 'untilCleared';
}

/**
 * Every cookie and local key Montaro sets. The cookie policy table is generated from this list,
 * so adding a cookie here updates the page; keep it in sync with the code that sets them.
 */
export const STORAGE_ENTRIES: readonly StorageEntry[] = [
  { name: 'montaro_session', kind: 'cookie', id: 'session', duration: 'session30d' },
  { name: 'montaro_csrf', kind: 'cookie', id: 'csrf', duration: 'session30d' },
  { name: LOCALE_COOKIE, kind: 'cookie', id: 'locale', duration: 'year' },
  { name: THEME_COOKIE, kind: 'cookie', id: 'theme', duration: 'year' },
  { name: 'montaro.*', kind: 'local', id: 'local', duration: 'untilCleared' },
];
