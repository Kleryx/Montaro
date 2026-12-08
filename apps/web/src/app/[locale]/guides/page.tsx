import { setRequestLocale } from 'next-intl/server';

import { GuidesList } from '@/features/guides/GuidesList';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <GuidesList />;
}
