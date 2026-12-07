'use client';

import type { MapTheme } from '@montaro/map-style';
import { useSyncExternalStore } from 'react';

const DARK_QUERY = '(prefers-color-scheme: dark)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function matches(query: string): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

function onMediaChange(query: string, callback: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const list = window.matchMedia(query);
  list.addEventListener('change', callback);
  return () => list.removeEventListener('change', callback);
}

function subscribeTheme(callback: () => void): () => void {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const stopMedia = onMediaChange(DARK_QUERY, callback);
  return () => {
    observer.disconnect();
    stopMedia();
  };
}

function currentTheme(): MapTheme {
  const theme = document.documentElement.dataset.theme;
  if (theme === 'light' || theme === 'dark' || theme === 'sun') return theme;
  return matches(DARK_QUERY) ? 'dark' : 'light';
}

/** The app theme (`data-theme` on `<html>`, see `components/theme.ts`), with „system” resolved. */
export function useMapTheme(): MapTheme {
  return useSyncExternalStore(subscribeTheme, currentTheme, () => 'light');
}

/** `prefers-reduced-motion: reduce`: camera moves become instant. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (callback) => onMediaChange(REDUCED_MOTION_QUERY, callback),
    () => matches(REDUCED_MOTION_QUERY),
    () => false,
  );
}
