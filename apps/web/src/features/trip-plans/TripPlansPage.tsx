'use client';

import { useTranslations } from 'next-intl';

import { TripForm } from './TripForm';
import { TripList } from './TripList';

export function TripPlansPage({ planId }: { planId?: string | null }) {
  const t = useTranslations('trip-plans');
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-8">
      <h1 className="text-3xl font-bold">{t('title')}</h1>
      <TripForm planId={planId ?? null} />
      <section aria-labelledby="my-plans" className="flex flex-col gap-4">
        <h2 id="my-plans" className="text-xl font-semibold">
          {t('list.title')}
        </h2>
        <TripList />
      </section>
    </div>
  );
}
