import { setRequestLocale } from 'next-intl/server';

import { MapView } from '@/features/map';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <MapView syncUrl className="h-[70dvh]" />;
}
