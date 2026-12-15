import { setRequestLocale } from 'next-intl/server';

import { VerifiedGuides } from '@/features/guide-applications/VerifiedGuides';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <VerifiedGuides />;
}
