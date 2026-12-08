import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';

import { loadTrail } from '@/features/trail-page/load';
import { TrailPage } from '@/features/trail-page/TrailPage';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { slug } = await params;
  const loaded = await loadTrail(slug);
  return loaded.kind === 'ok' ? { title: `${loaded.trail.name} · Montaro` } : {};
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const initial = await loadTrail(slug);
  // A missing trail is a real 404; a retired one is rendered by the page (410 in the API).
  if (initial.kind === 'missing') notFound();
  return <TrailPage slug={slug} initial={initial} />;
}
