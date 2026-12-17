'use client';

import { buttonVariants, Callout, Skeleton, Tabs } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { CollectionsTab } from '@/features/collections/CollectionsTab';
import { PlansTab } from '@/features/plans-list/PlansTab';
import { useSavedIds } from '@/features/saved-trails/hooks';
import { TripsTab } from '@/features/trips/TripsTab';
import { Link } from '@/i18n/navigation';

import { SavedTrailsTab } from './SavedTrailsTab';

/** `/saved`: trails, plans, collections and trips of the signed-in user. */
export function SavedPage() {
  const t = useTranslations('saved');
  const { query, anonymous } = useSavedIds();

  let body;
  if (query.isPending) {
    body = <Skeleton className="h-40" label={t('page.loading')} />;
  } else if (anonymous) {
    body = (
      <div className="flex flex-col items-start gap-4">
        <p>{t('page.loginRequired')}</p>
        <Link href="/login?next=/saved" className={buttonVariants({ variant: 'primary' })}>
          {t('page.login')}
        </Link>
      </div>
    );
  } else if (query.isError) {
    body = <Callout variant="critical" title={t('page.loadFailed')} />;
  } else {
    body = (
      <Tabs
        label={t('tabs.label')}
        items={[
          { value: 'trails', label: t('tabs.trails'), content: <SavedTrailsTab /> },
          { value: 'plans', label: t('tabs.plans'), content: <PlansTab /> },
          { value: 'collections', label: t('tabs.collections'), content: <CollectionsTab /> },
          { value: 'trips', label: t('tabs.trips'), content: <TripsTab /> },
        ]}
      />
    );
  }

  return (
    <div className="mx-auto flex max-w-page flex-col gap-6 p-4">
      <h1 className="text-3xl font-bold">{t('page.title')}</h1>
      {body}
    </div>
  );
}
