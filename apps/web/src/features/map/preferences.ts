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

/** Where the layers panel keeps the base map (#711, #712); `winter` changes the whole map style. */
export const BASEMAP_STORAGE_KEY = 'montaro.map.basemap';
const BASEMAP_EVENT = 'montaro:basemap';

function readWinter(): boolean {
  try {
    return window.localStorage.getItem(BASEMAP_STORAGE_KEY) === 'winter';
  } catch {
    return false;
  }
}

function subscribeBasemap(callback: () => void): () => void {
  window.addEventListener(BASEMAP_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(BASEMAP_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

/** Tells the open maps that the saved base map changed (same tab; other tabs get `storage`). */
export function announceBasemap(): void {
  window.dispatchEvent(new Event(BASEMAP_EVENT));
}

/** The map style: the winter map when chosen in the layers panel, else the app theme. */
export function useMapStyleTheme(): MapTheme {
  const theme = useMapTheme();
  const winter = useSyncExternalStore(subscribeBasemap, readWinter, () => false);
  return winter ? 'winter' : theme;
}

/** `prefers-reduced-motion: reduce`: camera moves become instant. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (callback) => onMediaChange(REDUCED_MOTION_QUERY, callback),
    () => matches(REDUCED_MOTION_QUERY),
    () => false,
  );
}
