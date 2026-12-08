import { setRequestLocale } from 'next-intl/server';

import { NewGroupPage } from '@/features/groups/NewGroupPage';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ plan?: string | string[] }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { plan } = await searchParams;
  return <NewGroupPage planId={(Array.isArray(plan) ? plan[0] : plan) ?? null} />;
}
