import { setRequestLocale } from 'next-intl/server';

import { AlertsPage } from '@/features/alerts/AlertsPage';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AlertsPage />;
}
