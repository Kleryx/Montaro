import { setRequestLocale } from 'next-intl/server';

import { EmergencyPage } from '@/features/emergency/EmergencyPage';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <EmergencyPage />;
}
