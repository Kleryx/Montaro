import { setRequestLocale } from 'next-intl/server';

import { FriendsPage } from '@/features/community/friends/FriendsPage';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <FriendsPage />;
}
