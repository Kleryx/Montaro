'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { useRouter } from '@/i18n/navigation';

const TIMEOUT_MS = 10_000;

/** Two decimals, about 1 km: enough to sort by distance, no more precise than that. */
function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * "Trails near you" (#656). The location is asked for only on click, never on load. With it,
 * Explore opens sorted by distance around it; refused, unavailable or too slow, Explore opens
 * without a location.
 */
export function NearMeButton({ className }: { className?: string }) {
  const t = useTranslations('landing');
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const withoutLocation = () => {
    setBusy(false);
    router.push('/explore');
  };

  const onClick = () => {
    if (busy) return;
    if (!('geolocation' in navigator)) {
      withoutLocation();
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const lon = round(coords.longitude);
        const lat = round(coords.latitude);
        router.push(`/explore?near=${lon},${lat}&sort=distance#map=11/${lat}/${lon}`);
      },
      withoutLocation,
      { enableHighAccuracy: false, timeout: TIMEOUT_MS, maximumAge: 600_000 },
    );
  };

  return (
    <button type="button" onClick={onClick} aria-busy={busy} className={className}>
      {busy ? t('hero.nearBusy') : t('hero.near')}
    </button>
  );
}
