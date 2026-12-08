import { setRequestLocale } from 'next-intl/server';

import { GroupDetail } from '@/features/groups/GroupDetail';

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <GroupDetail id={id} />;
}
