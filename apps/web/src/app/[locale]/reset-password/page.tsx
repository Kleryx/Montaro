import { setRequestLocale } from 'next-intl/server';

import { ResetForm } from '@/features/auth/ResetForm';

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
  return <ResetForm token={token ?? null} />;
}
