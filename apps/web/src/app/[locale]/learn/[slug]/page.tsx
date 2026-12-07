import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';

import { GUIDE_SLUGS, isGuideSlug, loadGuide } from '@/features/learn/content';
import { GuideArticle } from '@/features/learn/GuideArticle';
import { routing } from '@/i18n/routing';

export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.flatMap((locale) => GUIDE_SLUGS.map((slug) => ({ locale, slug })));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  if (!isGuideSlug(slug)) return {};
  const guide = loadGuide(slug, locale);
  return { title: `${guide.title} · Montaro`, description: guide.description };
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  if (!isGuideSlug(slug)) notFound();
  return <GuideArticle guide={loadGuide(slug, locale)} />;
}
