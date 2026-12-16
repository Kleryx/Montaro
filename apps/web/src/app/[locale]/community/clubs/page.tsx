import { setRequestLocale } from 'next-intl/server';

import { ClubsPage } from '@/features/community/clubs/ClubsPage';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ClubsPage />;
}
