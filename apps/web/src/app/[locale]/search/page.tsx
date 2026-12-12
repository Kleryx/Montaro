import { setRequestLocale } from 'next-intl/server';

import { SearchPage } from '@/features/search/SearchPage';

type Param = string | string[] | undefined;
const first = (value: Param) => (Array.isArray(value) ? value[0] : value);

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: Param; ai?: Param }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { q, ai } = await searchParams;
  return <SearchPage q={first(q) ?? ''} ai={first(ai) === '1'} />;
}
