import { setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';

import { NewsPage } from '@/features/news/NewsPage';
import { newsText } from '@/features/news/messages';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return { title: `${newsText(locale, 'title')} · Muntaro`, description: newsText(locale, 'intro') };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  // The filters live in the URL (`useSearchParams`), which needs a Suspense boundary at build time.
  return (
    <Suspense fallback={null}>
      <NewsPage />
    </Suspense>
  );
}
