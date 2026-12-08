import { setRequestLocale } from 'next-intl/server';

import { GearPage } from '@/features/gear/GearPage';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <GearPage />;
}
