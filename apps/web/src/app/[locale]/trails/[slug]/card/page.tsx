import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';

import { loadTrail } from '@/features/trail-page/load';
import { TrailCardPage } from '@/features/trail-card/TrailCardPage';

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
  return <TrailCardPage slug={slug} initial={initial} />;
}
