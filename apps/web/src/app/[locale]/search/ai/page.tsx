import { setRequestLocale } from 'next-intl/server';

import { AiSearchPage } from '@/features/ai-search/AiSearchPage';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AiSearchPage />;
}
