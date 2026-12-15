import { setRequestLocale } from 'next-intl/server';

import { MyToursPage } from '@/features/tours/MyToursPage';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <MyToursPage />;
}
