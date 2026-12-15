import { getTranslations, setRequestLocale } from 'next-intl/server';

import { HelpPage } from '@/features/help/HelpPage';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'help' });
  return { title: `${t('title')} · Muntaro`, description: t('intro') };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <HelpPage />;
}
