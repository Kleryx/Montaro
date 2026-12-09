'use client';

import { useEffect } from 'react';

import { useRouter } from '@/i18n/navigation';

// True once the app has navigated client-side in this page load. Explore leaves `#map=…` in the
// URL, so a click on the logo must not be mistaken for an old link.
let navigatedInApp = false;

// The address the browser loaded, read once when the app starts (this module loads with the
// header). The map writes `#map=…` again while it closes, after the logo was clicked, so the hash
// seen later on the landing page can be the map's own and not an old link.
const loaded =
  typeof window === 'undefined'
    ? { path: '', hash: '' }
    : { path: window.location.pathname, hash: window.location.hash };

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
    if (navigatedInApp || window.location.pathname !== loaded.path) return;
    if (loaded.hash.startsWith('#map=')) router.replace(`/explore${loaded.hash}`);
  }, [router]);
  return null;
}
