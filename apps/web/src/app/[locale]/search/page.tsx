import { setRequestLocale } from 'next-intl/server';

import { SearchPage } from '@/features/search/SearchPage';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { q } = await searchParams;
  return <SearchPage q={(Array.isArray(q) ? q[0] : q) ?? ''} />;
}
