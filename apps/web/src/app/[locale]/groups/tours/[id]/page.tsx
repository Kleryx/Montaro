import { setRequestLocale } from 'next-intl/server';

import { TourDetail } from '@/features/groups/tours/TourDetail';

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <TourDetail id={id} />;
}
