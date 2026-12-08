'use client';

import { buttonVariants } from '@montaro/ui';
import NextLink from 'next/link';
import { useLocale, useTranslations } from 'next-intl';

import { routing } from '@/i18n/routing';
import type { TrailDetail } from '@/features/trail-page/api';

/**
 * Link to the printable trail card (`/trails/[slug]/card`). The locale prefix follows the routing
 * (`as-needed`); a plain link keeps the slot importable without the navigation runtime.
 */
export function TrailCardLink({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-card');
  const locale = useLocale();
  const prefix = locale === routing.defaultLocale ? '' : `/${locale}`;
  return (
    <NextLink
      href={`${prefix}/trails/${encodeURIComponent(trail.slug)}/card`}
      className={buttonVariants({ variant: 'secondary' })}
    >
      {t('link')}
    </NextLink>
  );
}
