import { setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';

import { ComparePage } from '@/features/trail-compare/ComparePage';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  // The page reads the URL (`useSearchParams`), which needs a Suspense boundary at build time.
  return (
    <Suspense fallback={null}>
      <ComparePage />
    </Suspense>
  );
}
