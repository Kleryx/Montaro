'use client';

import { useEffect } from 'react';

import { useRouter } from '@/i18n/navigation';

// True once the app has navigated client-side in this page load. Explore leaves `#map=…` in the
// URL, so a click on the logo must not be mistaken for an old link.
let navigatedInApp = false;

/**
 * The path the browser loaded this document at. Read from the navigation entry, not when this
 * module loads: in production the landing chunk loads only when the landing page is shown, so a
 * value read then would already be the landing page's own address after a click on the logo, with
 * the `#map=…` the closing map left behind, and Explore would open again by itself.
 */
function loadedPath(): string | null {
  const entry = performance.getEntriesByType('navigation')[0] as
    PerformanceNavigationTiming | undefined;
  if (!entry) return null;
  try {
    return new URL(entry.name).pathname;
  } catch {
    return null;
  }
}

export function markInAppNavigation() {
  navigatedInApp = true;
}

/**
 * Explore was at `/` until #636. The server never sees a hash, so an old `/#map=…` link reaches
 * the landing page; it moves on to `/explore` at the same map position. Only on a full page
 * load: in-app navigation to `/` stays on the landing page.
 */
export function LegacyMapHash() {
  const router = useRouter();
  useEffect(() => {
    if (navigatedInApp || window.location.pathname !== loadedPath()) return;
    const hash = window.location.hash;
    if (hash.startsWith('#map=')) router.replace(`/explore${hash}`);
  }, [router]);
  return null;
}
