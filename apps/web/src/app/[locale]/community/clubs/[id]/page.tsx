import { setRequestLocale } from 'next-intl/server';

import { ClubPage } from '@/features/community/clubs/ClubPage';

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <ClubPage id={decodeURIComponent(id)} />;
}
