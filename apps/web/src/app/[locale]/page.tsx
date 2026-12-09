import { getTranslations, setRequestLocale } from 'next-intl/server';

import { LandingPage } from '@/features/landing/LandingPage';
import { loadLandingTrails } from '@/features/landing/load';
import { localePath, siteUrl, toLocale } from '@/features/seo/site';
import { routing } from '@/i18n/routing';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'landing' });
  const languages: Record<string, string> = {};
  for (const l of routing.locales) languages[l] = `${siteUrl()}${localePath(l, '/')}`;
  languages['x-default'] = `${siteUrl()}${localePath(routing.defaultLocale, '/')}`;
  const url = `${siteUrl()}${localePath(toLocale(locale), '/')}`;
  return {
    title: t('meta.title'),
    description: t('meta.description'),
    alternates: { canonical: url, languages },
    openGraph: { title: t('meta.title'), description: t('meta.description'), url, type: 'website' },
  };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LandingPage trails={await loadLandingTrails(locale)} />;
}
