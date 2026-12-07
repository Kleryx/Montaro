import { setRequestLocale } from 'next-intl/server';

import { ContactAnswer } from '@/features/trip-plans/ContactAnswer';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { token } = await searchParams;
  return <ContactAnswer answer="confirm" token={token ?? null} />;
}
