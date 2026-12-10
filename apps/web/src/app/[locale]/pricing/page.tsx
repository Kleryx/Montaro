import { getTranslations, setRequestLocale } from 'next-intl/server';

import { Pricing } from '@/features/billing/Pricing';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'billing' });
  return { title: t('pricing.title'), description: t('pricing.metaDescription') };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <Pricing />;
}
