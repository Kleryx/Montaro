import { setRequestLocale } from 'next-intl/server';

import { SupporterResult } from '@/features/billing/SupporterResult';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <SupporterResult kind="success" />;
}
