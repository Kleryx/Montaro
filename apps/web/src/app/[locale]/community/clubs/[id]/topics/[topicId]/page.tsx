import { setRequestLocale } from 'next-intl/server';

import { redirect } from '@/i18n/navigation';

/** Clubs were removed from the community (#1376): the old addresses lead to the feed. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  redirect({ href: '/community', locale });
}
