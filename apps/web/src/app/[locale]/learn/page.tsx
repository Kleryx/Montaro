import { getTranslations, setRequestLocale } from 'next-intl/server';

import { GUIDE_SLUGS, loadGuide } from '@/features/learn/content';
import { LearnIndex } from '@/features/learn/LearnIndex';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'learn' });
  return { title: `${t('title')} · Montaro`, description: t('intro') };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LearnIndex guides={GUIDE_SLUGS.map((slug) => loadGuide(slug, locale))} />;
}
