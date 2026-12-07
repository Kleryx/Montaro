import { setRequestLocale } from 'next-intl/server';

import { VerifyEmail } from '@/features/auth/VerifyEmail';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ token?: string; next?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { token, next } = await searchParams;
  return <VerifyEmail token={token ?? null} next={next} />;
}
