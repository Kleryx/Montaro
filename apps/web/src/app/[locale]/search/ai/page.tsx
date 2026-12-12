import { setRequestLocale } from 'next-intl/server';

import { redirect } from '@/i18n/navigation';

/** The AI search lives on the one search page: `/search/ai` leads to `/search?ai=1`. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  redirect({ href: '/search?ai=1', locale });
}
