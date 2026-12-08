'use client';

import { Button } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState, useSyncExternalStore } from 'react';

import { getPathname, Link } from '@/i18n/navigation';
import type { TrailDetail } from '@/features/trail-page/api';

import { PRINT_CSS } from './print';
import { TrailCard } from './TrailCard';

const subscribe = () => () => undefined;
const browserOrigin = () => window.location.origin;
const serverOrigin = () => null;

/** The screen view: the card at its print size, and the print button. */
export function TrailCardView({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-card');
  const locale = useLocale();
  const origin = useSyncExternalStore(subscribe, browserOrigin, serverOrigin);
  const [generatedAt, setGeneratedAt] = useState<Date | null>(null);
  useEffect(() => setGeneratedAt(new Date()), []);

  const path = getPathname({ href: `/trails/${encodeURIComponent(trail.slug)}`, locale });
  const trailUrl = origin ? `${origin}${path}` : null;

  return (
    <div className="flex flex-col items-start gap-4 py-4">
      <style>{PRINT_CSS}</style>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => window.print()}>{t('print')}</Button>
        <Link
          href={`/trails/${encodeURIComponent(trail.slug)}`}
          className="inline-flex min-h-11 items-center underline"
        >
          {t('back')}
        </Link>
      </div>
      <p className="text-sm text-text-muted">{t('hint')}</p>
      <div className="max-w-full overflow-x-auto">
        {generatedAt ? (
          <TrailCard trail={trail} trailUrl={trailUrl} generatedAt={generatedAt} />
        ) : (
          <p role="status" className="text-text-muted">
            {t('loading')}
          </p>
        )}
      </div>
    </div>
  );
}
