import { setRequestLocale } from 'next-intl/server';

import { ToursPage } from '@/features/groups/tours/ToursPage';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ToursPage />;
}
