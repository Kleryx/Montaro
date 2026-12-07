import { setRequestLocale } from 'next-intl/server';

import { LoginForm } from '@/features/auth/LoginForm';

type Search = Promise<{ next?: string; error?: string }>;

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Search;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { next, error } = await searchParams;
  return <LoginForm next={next} oauthError={error} />;
}
