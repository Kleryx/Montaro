import { setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';

import { TrailsPage } from '@/features/explore/TrailsPage';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  // The page reads the URL (`useSearchParams`), which needs a Suspense boundary at build time.
  return (
    <Suspense fallback={null}>
      <TrailsPage />
    </Suspense>
  );
}
