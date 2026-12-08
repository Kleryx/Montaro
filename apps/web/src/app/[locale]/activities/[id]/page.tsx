import { setRequestLocale } from 'next-intl/server';

import { ActivityDetailPage } from '@/features/activity-detail/ActivityDetail';

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <ActivityDetailPage id={id} />;
}
