import { setRequestLocale } from 'next-intl/server';

import { TripNewPage } from '@/features/trips/TripEditor';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <TripNewPage />;
}
