import { setRequestLocale } from 'next-intl/server';

import { ProfilePage } from '@/features/community/ProfilePage';

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; nume: string }>;
}) {
  const { locale, nume } = await params;
  setRequestLocale(locale);
  return <ProfilePage handle={decodeURIComponent(nume)} />;
}
