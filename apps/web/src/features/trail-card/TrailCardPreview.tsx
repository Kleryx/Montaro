'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState, useSyncExternalStore } from 'react';

import { getPathname } from '@/i18n/navigation';
import type { TrailDetail } from '@/features/trail-page/api';

import { PRINT_CSS } from './print';
import { TrailCard } from './TrailCard';

const subscribe = () => () => undefined;
const browserOrigin = () => window.location.origin;
const serverOrigin = () => null;

/** The card at its print size, with the print stylesheet; shared by the page and the dialog. */
export function TrailCardPreview({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-card');
  const locale = useLocale();
  const origin = useSyncExternalStore(subscribe, browserOrigin, serverOrigin);
  const [generatedAt, setGeneratedAt] = useState<Date | null>(null);
  useEffect(() => setGeneratedAt(new Date()), []);

  const path = getPathname({ href: `/trails/${encodeURIComponent(trail.slug)}`, locale });
  const trailUrl = origin ? `${origin}${path}` : null;

  return (
    <div className="max-w-full overflow-x-auto">
      <style>{PRINT_CSS}</style>
      {generatedAt ? (
        <TrailCard trail={trail} trailUrl={trailUrl} generatedAt={generatedAt} />
      ) : (
        <p role="status" className="text-text-muted">
          {t('loading')}
        </p>
      )}
    </div>
  );
}
