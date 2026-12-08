import { setRequestLocale } from 'next-intl/server';

import { JoinGroup } from '@/features/groups/JoinGroup';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { token } = await searchParams;
  return <JoinGroup token={(Array.isArray(token) ? token[0] : token) ?? null} />;
}
