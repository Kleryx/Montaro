import { setRequestLocale } from 'next-intl/server';

import { GroupsPage } from '@/features/groups/GroupsPage';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <GroupsPage />;
}
