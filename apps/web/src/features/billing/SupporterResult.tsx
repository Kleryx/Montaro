'use client';

import { Button, EmptyState } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

/** `/supporter/success` and `/supporter/cancel`: where Stripe Checkout sends the visitor back. */
export function SupporterResult({ kind }: { kind: 'success' | 'cancel' }) {
  const t = useTranslations('billing');
  return (
    <div className="mx-auto flex max-w-page-narrow flex-col items-start gap-4">
      <EmptyState
        title={t(`result.${kind}.title`)}
        description={t(`result.${kind}.description`)}
        headingLevel={1}
      />
      <Button asChild variant="secondary">
        <Link href={kind === 'success' ? '/account/billing' : '/pricing'}>
          {t(`result.${kind}.action`)}
        </Link>
      </Button>
    </div>
  );
}
