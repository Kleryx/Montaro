import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';

import { loadTrail } from '@/features/trail-page/load';
import { MapPrintPage } from '@/features/map-print/MapPrintPage';

export const metadata = { robots: { index: false } };

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const initial = await loadTrail(slug);
  if (initial.kind === 'missing') notFound();
  return <MapPrintPage slug={slug} initial={initial} />;
}
