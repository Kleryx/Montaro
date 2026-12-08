import { getTranslations, setRequestLocale } from 'next-intl/server';

import { OnboardingPage } from '@/features/onboarding/OnboardingPage';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'onboarding' });
  return { title: `${t('title')} · Montaro`, description: t('intro') };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <OnboardingPage />;
}
