'use client';

import { Button, Skeleton } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Link } from '@/i18n/navigation';
import { useEntitlements } from '@/lib/entitlements';

/**
 * Shows `children` when the user's plan includes `feature`; otherwise the "Upgrade to Plus"
 * button in its place. Convenience only: the API answers `402 plan_required` either way.
 * While the plan loads, or if it cannot be read, nothing is unlocked.
 */
export function PlusGate({ feature, children }: { feature: string; children: ReactNode }) {
  const t = useTranslations('billing');
  const entitlements = useEntitlements();
  if (entitlements.isPending) return <Skeleton className="h-10" label={t('loading')} />;
  if (entitlements.has(feature)) return <>{children}</>;
  return (
    <div className="flex flex-col items-start gap-2" data-feature={feature}>
      <p>{t('gate.needsPlus')}</p>
      <Button asChild>
        <Link href="/supporter">{t('gate.upgrade')}</Link>
      </Button>
    </div>
  );
}
