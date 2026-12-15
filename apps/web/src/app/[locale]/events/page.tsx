import { setRequestLocale } from 'next-intl/server';

import { EventsPage } from '@/features/events/EventsPage';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <EventsPage />;
}
