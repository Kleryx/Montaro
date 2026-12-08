import { setRequestLocale } from 'next-intl/server';

import { ActivitiesList } from '@/features/activities/ActivitiesList';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ActivitiesList />;
}
