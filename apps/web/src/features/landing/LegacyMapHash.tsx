'use client';

import { useEffect } from 'react';

import { useRouter } from '@/i18n/navigation';

/**
 * Explore was at `/` until #636. The server never sees a hash, so an old `/#map=…` link reaches
 * the landing page; it moves on to `/explore` at the same map position.
 */
export function LegacyMapHash() {
  const router = useRouter();
  useEffect(() => {
    const { hash } = window.location;
    if (hash.startsWith('#map=')) router.replace(`/explore${hash}`);
  }, [router]);
  return null;
}
