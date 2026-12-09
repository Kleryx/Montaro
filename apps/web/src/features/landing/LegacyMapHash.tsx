'use client';

import { useEffect } from 'react';

import { useRouter } from '@/i18n/navigation';

// True once the app has navigated client-side in this page load. Explore leaves `#map=…` in the
// URL, so a click on the logo must not be mistaken for an old link.
let navigatedInApp = false;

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
    if (navigatedInApp) return;
    const { hash } = window.location;
    if (hash.startsWith('#map=')) router.replace(`/explore${hash}`);
  }, [router]);
  return null;
}
