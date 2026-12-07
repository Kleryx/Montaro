import { setRequestLocale } from 'next-intl/server';

import { RegisterForm } from '@/features/auth/RegisterForm';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { next } = await searchParams;
  return <RegisterForm next={next} />;
}
