import { setRequestLocale } from 'next-intl/server';

import { TripEditPage } from '@/features/trips/TripEditor';

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <TripEditPage id={id} />;
}
