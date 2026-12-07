import { setRequestLocale } from 'next-intl/server';

import { TripPlansPage } from '@/features/trip-plans/TripPlansPage';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ plan?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { plan } = await searchParams;
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(plan ?? '');
  return <TripPlansPage planId={valid ? plan : null} />;
}
