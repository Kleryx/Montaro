'use client';

import { useSyncExternalStore } from 'react';

/** Whether a CSS media query matches; `fallback` on the server and where `matchMedia` is missing. */
export function useMediaQuery(query: string, fallback = false): boolean {
  return useSyncExternalStore(
    (callback) => {
      if (typeof window.matchMedia !== 'function') return () => {};
      const list = window.matchMedia(query);
      list.addEventListener('change', callback);
      return () => list.removeEventListener('change', callback);
    },
    () => (typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : fallback),
    () => fallback,
  );
}
