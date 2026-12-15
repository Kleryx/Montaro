import { setRequestLocale } from 'next-intl/server';

import { NewTourPage } from '@/features/groups/tours/NewTourPage';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <NewTourPage />;
}
