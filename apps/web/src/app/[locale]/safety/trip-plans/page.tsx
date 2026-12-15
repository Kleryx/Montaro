import { setRequestLocale } from 'next-intl/server';

import { TripPlansPage } from '@/features/trip-plans/TripPlansPage';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ plan?: string; trail?: string; trailName?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { plan, trail, trailName } = await searchParams;
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(plan ?? '');
  const trailValid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    trail ?? '',
  );
  return (
    <TripPlansPage
      planId={valid ? plan : null}
      trailId={trailValid ? trail : null}
      trailName={trailValid && trailName ? trailName.slice(0, 120) : null}
    />
  );
}
