'use client';

import { Button } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import type { TrailDetail } from '@/features/trail-page/api';

import { TrailCardPreview } from './TrailCardPreview';

/** The screen view: the card at its print size, and the print button. */
export function TrailCardView({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-card');

  return (
    <div className="flex flex-col items-start gap-4 py-4">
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
      <TrailCardPreview trail={trail} />
    </div>
  );
}
