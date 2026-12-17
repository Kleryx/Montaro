'use client';

import { useTranslations } from 'next-intl';

import { TripForm } from './TripForm';
import { TripList } from './TripList';

export function TripPlansPage({
  planId,
  trailId,
  trailName,
}: {
  planId?: string | null;
  /** A trail to start the form with (from the trail page); the person can still change it. */
  trailId?: string | null;
  trailName?: string | null;
}) {
  const t = useTranslations('trip-plans');
  return (
    <div className="mx-auto flex max-w-page-narrow flex-col gap-8">
      <h1 className="text-3xl font-bold">{t('title')}</h1>
      <TripForm planId={planId ?? null} trailId={trailId ?? null} trailName={trailName ?? null} />
      <section aria-labelledby="my-plans" className="flex flex-col gap-4">
        <h2 id="my-plans" className="text-xl font-semibold">
          {t('list.title')}
        </h2>
        <TripList />
      </section>
    </div>
  );
}
