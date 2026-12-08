import { setRequestLocale } from 'next-intl/server';

import { Peaks } from '@/features/peaks/Peaks';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <Peaks />;
}
