'use client';

import { useTranslations } from 'next-intl';

/**
 * Refuges are usually open at all times and free, as emergency shelter; a general note, never a
 * status: the state of each refuge stays unknown until someone reports it.
 */
export function RefugeNotice({ category, className = '' }: { category: string; className?: string }) {
  const t = useTranslations('hut-status');
  if (category !== 'wilderness_hut') return null;
  return <p className={`rounded-md bg-surface-muted px-2 py-1 text-xs ${className}`}>{t('refugeNotice')}</p>;
}
