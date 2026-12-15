import { setRequestLocale } from 'next-intl/server';

import { PeaksIndex } from '@/features/peaks/PeaksIndex';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <PeaksIndex />;
}
