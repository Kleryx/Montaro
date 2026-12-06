import { setRequestLocale } from 'next-intl/server';

import { ComingSoon } from '@/components/ComingSoon';

export default async function TrailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ComingSoon titleKey="pages.trail" />;
}
