import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';

import { LiveView } from '@/features/live-view/LiveView';

// The link is a secret: never indexed, and never sent on as a referrer.
export const metadata: Metadata = {
  title: 'Montaro',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; token: string }>;
}) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  return <LiveView token={token} />;
}
